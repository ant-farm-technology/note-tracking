# Jenkins CI/CD cho StickyTodo (note-core)

Hướng dẫn cấu hình **trọn vẹn** để pipeline trong repo này chạy trên stack
[docker-registry](https://github.com/) (Jenkins + Harbor + Nginx / Cloudflare Flexible)
đã có sẵn của bạn.

Pipeline hiện tại CI/CD **sync server** (.NET API + PostgreSQL) qua Docker → Harbor,
và tùy chọn kiểm tra frontend (`npm run build`). App desktop Tauri (Windows) **không**
được build trên agent Linux — cài đặt thủ công bằng `npm run tauri build` trên máy Windows.

---

## 1. Những gì đã có trong repo

| File | Vai trò |
|------|---------|
| [`Jenkinsfile`](../Jenkinsfile) | Pipeline: check client → build .NET → build/push image → deploy compose → smoke `/health` |
| [`server/Dockerfile`](../server/Dockerfile) | Multi-stage image `stickytodo-api` (listen `:8080`) |
| [`server/docker-compose.yml`](../server/docker-compose.yml) | Stack `db` (Postgres 16) + `api` |
| [`server/.env.example`](../server/.env.example) | Template secrets cho deploy |

Image Harbor mặc định: `harbor.volcanion.vn/myorg/stickytodo-api:<BUILD_NUMBER|latest>`.

---

## 2. Chuẩn bị Harbor

1. Đăng nhập https://harbor.volcanion.vn (user `admin`).
2. Tạo project **`myorg`** (hoặc đổi `HARBOR_PROJECT` trong `Jenkinsfile` cho khớp).
3. User push CI: **`ci-jenkins`** (đã tạo bởi `scripts/create-harbor-users.sh` của ci-stack).
4. Cấp quyền **Maintainer** (hoặc ít nhất Push) cho `ci-jenkins` trên project `myorg`.
5. Kiểm tra login từ máy có Docker:

```bash
docker login harbor.volcanion.vn -u ci-jenkins
```

---

## 3. Chuẩn bị Jenkins agent (Docker CLI)

Container `jenkins` đã mount `/var/run/docker.sock`. Cần **docker CLI** bên trong image Jenkins:

```bash
docker exec -u root -it jenkins bash
# Debian/Ubuntu-based jenkins image:
apt-get update && apt-get install -y docker.io curl
docker version
exit
```

> Lưu ý: mỗi lần recreate container Jenkins, cần cài lại CLI **hoặc** dùng custom
> Dockerfile kế thừa `jenkins/jenkins:lts-jdk21` và `apt-get install docker.io`.
> Plugin đã có trong `jenkins/plugins.txt` của ci-stack: `docker-workflow`, `git`,
> `github`, `credentials-binding`, `pipeline-model-definition`, `ws-cleanup`, ...

Trong Jenkins UI:

- **Manage Jenkins → Nodes → Built-In Node → Configure**
- **Number of executors** = `1` (khuyến nghị trên máy 8 GB RAM)

---

## 4. Credential Harbor trong Jenkins

1. **Manage Jenkins → Credentials → (global) → Add Credentials**
2. Kind: **Username with password**
3.:
   - **Username:** `ci-jenkins`
   - **Password:** mật khẩu Harbor CI (trong `accounts/ACCOUNTS.txt` / `.env` ci-stack)
   - **ID:** `harbor-credentials` ← phải khớp `DOCKER_CRED` trong `Jenkinsfile`
   - **Description:** `Harbor ci-jenkins push`

---

## 5. Credential Git (nếu repo private)

| Host | Kind | Gợi ý |
|------|------|--------|
| GitHub | Username + password (PAT) hoặc SSH Username with private key | Scope: Global |
| Gitea / GitLab self-host | tương tự | |

ID credential Git dùng khi tạo job (bước 7), không hard-code trong `Jenkinsfile`.

---

## 6. Secrets trên máy deploy (`/opt/stickytodo`)

Pipeline hỗ trợ hai chế độ:

| `DEPLOY_HOST` | Hành vi |
|---------------|---------|
| *(để trống)* | Deploy trên **cùng host** Jenkins (qua `docker.sock`) |
| IP/hostname | Deploy qua **SSH** credential `jenkins-cd` sang server khác |

Chuẩn bị trên **server deploy** (hoặc Jenkins host nếu deploy local) trước lần deploy đầu:

```bash
sudo mkdir -p /opt/stickytodo
sudo cp /path/to/note-core/server/.env.example /opt/stickytodo/.env
sudo nano /opt/stickytodo/.env
```

Đặt tối thiểu:

```env
POSTGRES_PASSWORD=<mật-khẩu-mạnh>
JWT_KEY=<chuỗi-ngẫu-nhiên-≥32-ký-tự>   # openssl rand -base64 48
API_HOST_PORT=5199
# STICKYTODO_IMAGE / TAG sẽ bị Jenkins ghi đè mỗi build
```

Nếu chưa tạo `.env`, pipeline **local** sẽ copy từ `.env.example` và **cảnh báo** — nhớ sửa secrets ngay.  
Deploy **remote** bắt buộc phải có `.env` sẵn trên server (pipeline không tạo giúp).

Mở firewall nội bộ nếu API cần truy cập từ ngoài origin (qua Cloudflare/nginx riêng).
Port mặc định host: **5199**.

### 6.1 Deploy sang server khác (SSH `jenkins-cd`)

**Trên server deploy** (không phải máy Jenkins):

1. Cài Docker Engine + Docker Compose v2 (`docker compose version`).
2. User SSH trong credential `jenkins-cd` phải chạy được `docker` (thêm vào group `docker` hoặc dùng `root`).
3. Thêm **public key** của `jenkins-cd` vào `~/.ssh/authorized_keys` của user đó.
4. Tạo `/opt/stickytodo/.env` với secrets (xem mẫu trên).
5. Mở port **5199** (hoặc port trong `API_HOST_PORT`) nếu nginx/Cloudflare trỏ vào server này.

**Trên Jenkins** (credential đã có sẵn theo ảnh):

| ID | Dùng cho |
|----|----------|
| `harbor-credentials` | Build + push image; `docker login` trên server deploy để pull |
| `github-token` | Checkout repo private |
| `jenkins-cd` | SSH Username with private key → deploy remote |

**Cấu hình job:** Build with Parameters → điền `DEPLOY_HOST` = IP/hostname server deploy (không gồm user — user lấy từ credential `jenkins-cd`).

**Nginx / Cloudflare:** nếu API chạy trên server mới, sửa upstream `stickytodo.volcanion.vn` trỏ tới IP server deploy:5199 thay vì Jenkins host.

**Kiểm tra SSH từ container Jenkins** (một lần):

```bash
docker exec -it jenkins bash
apt-get update && apt-get install -y openssh-client
ssh -i /path/to/key user@DEPLOY_HOST docker ps
```

---

## 7. Tạo Pipeline job

1. **New Item** → tên ví dụ: `note-core` → **Pipeline** → OK.
2. **General**
   - ☑ Discard old builds → Keep 20
   - (tuỳ chọn) ☑ GitHub project → URL repo
3. **Build Triggers** (chọn một):
   - **GitHub hook trigger for GITScm polling** — cần webhook GitHub → `https://jenkins.volcanion.vn/github-webhook/`
   - hoặc **Poll SCM**: `H/5 * * * *`
   - hoặc chỉ **Build Now** thủ công
4. **Pipeline**
   - Definition: **Pipeline script from SCM**
   - SCM: **Git**
   - Repository URL: URL repo `note-core`
   - Credentials: credential Git (bước 5) nếu private
   - Branches to build: `*/main` (hoặc `*/master`)
   - Script Path: `Jenkinsfile`
5. Save → **Build with Parameters**

### Tham số mỗi lần build

| Param | Mặc định | Ý nghĩa |
|-------|----------|---------|
| `DEPLOY_HOST` | *(trống)* | IP server deploy; trống = deploy local |
| `DEPLOY_PATH` | `/opt/stickytodo` | Thư mục compose trên host |
| `DEPLOY` | `true` | Push xong thì `compose up` |
| `RUN_CLIENT_CHECKS` | `true` | Chạy `npm ci && npm run build` |

Tắt `DEPLOY` khi chỉ muốn CI (verify + push image), không restart stack.

---

## 8. Webhook GitHub (tự động build)

1. Repo GitHub → **Settings → Webhooks → Add webhook**
2. Payload URL: `https://jenkins.volcanion.vn/github-webhook/`
3. Content type: `application/json`
4. Events: **Just the push event** (hoặc PRs nếu cần)
5. Trên Jenkins job: bật **GitHub hook trigger for GITScm polling**
6. Plugin **GitHub** đã có trong `plugins.txt` của ci-stack

---

## 9. Luồng pipeline (tóm tắt)

```text
Checkout
  → Client checks (node:20) npm ci + npm run build
  → Server build (dotnet sdk:10) restore + build Release
  → docker build server/Dockerfile → push Harbor :BUILD_NUMBER + :latest
  → (local) copy compose → /opt/stickytodo → compose pull/up
  → (remote) scp compose + ssh compose pull/up qua jenkins-cd
  → curl health trên host deploy (local hoặc remote)
```

API container:

- Listen trong container: `:8080`
- Map host: `API_HOST_PORT` (mặc định 5199)
- Auto **EF Core Migrate** khi start
- Health: `GET /health`

---

## 10. Dùng API từ app StickyTodo

Trong app (Settings / Login): điền **Server URL**, ví dụ:

- Cùng máy / LAN: `http://<IP-server>:5199`
- Qua nginx + Cloudflare (ci-stack): `https://stickytodo.volcanion.vn`

CORS mặc định cho phép origin Tauri / Vite. Thêm origin bằng biến
`CORS_ALLOWED_ORIGINS` trong `.env` (phân tách `;`, **phải bọc dấu ngoặc kép**).

Health check công khai (sau khi DNS + nginx):

```bash
curl -fsS https://stickytodo.volcanion.vn/health
```

---

## 11. Chạy local (không cần Jenkins)

```powershell
cd server
cp .env.example .env   # sửa POSTGRES_PASSWORD, JWT_KEY
docker compose up -d --build
curl http://localhost:5199/health
```

---

## 12. Checklist “thực thi trọn vẹn”

- [ ] Harbor project `myorg` tồn tại; `ci-jenkins` push được
- [ ] Jenkins credential ID = `harbor-credentials`
- [ ] Docker CLI có trong container Jenkins (`docker version`)
- [ ] `/opt/stickytodo/.env` đã set `POSTGRES_PASSWORD` + `JWT_KEY`
- [ ] Job Pipeline từ SCM, Script Path = `Jenkinsfile`
- [ ] Build xanh: push Harbor + smoke `/health` OK
- [ ] App desktop trỏ đúng Server URL và login/register được

---

## 13. Troubleshooting

| Triệu chứng | Cách xử lý |
|-------------|------------|
| `unknown flag: --env-file` / không có `docker compose` | Trong container Jenkins chưa có Compose v2 plugin — pipeline sẽ tự cài, hoặc chạy một lần: `mkdir -p /usr/local/lib/docker/cli-plugins && curl -fsSL https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose && chmod +x /usr/local/lib/docker/cli-plugins/docker-compose` |
| `npm ci` báo thiếu `package-lock.json` dù repo có file | Docker-in-Docker path mismatch: pipeline phải dùng `--volumes-from "$(hostname)"`, không mount `-v "$PWD":...` |
| `docker: not found` trong job | Cài `docker.io` vào container Jenkins (mục 3) |
| `unauthorized` khi push | Sai ID credential / mật khẩu `ci-jenkins` / thiếu quyền project |
| Smoke fail, API log `password authentication failed` | Sửa `POSTGRES_PASSWORD` trong `/opt/stickytodo/.env`, `docker compose up -d` lại |
| Smoke fail, JWT / config | `JWT_KEY` trống hoặc quá ngắn — set lại trong `.env` |
| Client stage fail (npm) | Agent cần pull được `node:20-bookworm` từ Docker Hub |
| Server stage fail (dotnet) | Agent cần pull `mcr.microsoft.com/dotnet/sdk:10.0` |
| App không sync / CORS | Thêm origin vào `CORS_ALLOWED_ORIGINS`, restart `api` |

Xem log:

```bash
docker logs stickytodo-api --tail 100
docker logs jenkins --tail 100
```
