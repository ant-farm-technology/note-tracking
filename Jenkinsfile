pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 45, unit: 'MINUTES')
    }

    parameters {
        string(
            name: 'DEPLOY_HOST',
            defaultValue: '',
            description: 'IP/hostname server deploy (VD: 203.0.113.50). Để trống = deploy trên cùng host Jenkins'
        )
        string(
            name: 'DEPLOY_PATH',
            defaultValue: '/opt/stickytodo',
            description: 'Thư mục docker-compose + .env trên server deploy'
        )
        booleanParam(
            name: 'DEPLOY',
            defaultValue: true,
            description: 'Sau khi push Harbor: pull image và docker compose up -d'
        )
        booleanParam(
            name: 'RUN_CLIENT_CHECKS',
            defaultValue: true,
            description: 'npm ci + npm run build (TypeScript/Vite) trong container node:20'
        )
    }

    environment {
        REGISTRY       = 'harbor.volcanion.vn'
        HARBOR_PROJECT = 'myorg'
        IMAGE_NAME     = "${HARBOR_PROJECT}/stickytodo-api"
        DOCKER_CRED    = 'harbor-credentials'
        SSH_CRED       = 'jenkins-cd'
        FULL_IMAGE     = "${REGISTRY}/${IMAGE_NAME}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Client checks') {
            when {
                expression { return params.RUN_CLIENT_CHECKS }
            }
            steps {
                sh '''
                    set -e
                    docker run --rm \
                      --volumes-from "$(hostname)" \
                      -w "$PWD" \
                      node:20-bookworm \
                      bash -lc 'npm ci && npm run build'
                '''
            }
        }

        stage('Server build') {
            steps {
                sh '''
                    set -e
                    docker run --rm \
                      --volumes-from "$(hostname)" \
                      -w "$PWD" \
                      mcr.microsoft.com/dotnet/sdk:10.0 \
                      bash -lc 'dotnet restore server/StickyTodo.sln && dotnet build server/StickyTodo.sln -c Release --no-restore'
                '''
            }
        }

        stage('Docker build & push') {
            steps {
                withCredentials([usernamePassword(
                    credentialsId: env.DOCKER_CRED,
                    usernameVariable: 'REG_USER',
                    passwordVariable: 'REG_PASS'
                )]) {
                    sh '''
                        set -e
                        echo "$REG_PASS" | docker login "$REGISTRY" -u "$REG_USER" --password-stdin

                        docker build \
                          -t "${FULL_IMAGE}:${BUILD_NUMBER}" \
                          -t "${FULL_IMAGE}:latest" \
                          -f server/Dockerfile \
                          server

                        docker push "${FULL_IMAGE}:${BUILD_NUMBER}"
                        docker push "${FULL_IMAGE}:latest"
                    '''
                }
            }
        }

        stage('Deploy local') {
            when {
                allOf {
                    expression { return params.DEPLOY }
                    expression { return !params.DEPLOY_HOST?.trim() }
                }
            }
            steps {
                withCredentials([usernamePassword(
                    credentialsId: env.DOCKER_CRED,
                    usernameVariable: 'REG_USER',
                    passwordVariable: 'REG_PASS'
                )]) {
                    sh '''
                        set -e
                        DEPLOY_PATH="${DEPLOY_PATH}"
                        mkdir -p "$DEPLOY_PATH"
                        cp server/docker-compose.yml "$DEPLOY_PATH/docker-compose.yml"
                        if [ ! -f "$DEPLOY_PATH/.env" ]; then
                          cp server/.env.example "$DEPLOY_PATH/.env"
                          echo "WARNING: created $DEPLOY_PATH/.env from example — set POSTGRES_PASSWORD and JWT_KEY"
                        fi
                        if ! docker compose version >/dev/null 2>&1; then
                          mkdir -p /usr/local/lib/docker/cli-plugins
                          curl -fsSL \
                            "https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64" \
                            -o /usr/local/lib/docker/cli-plugins/docker-compose
                          chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
                        fi
                        cd "$DEPLOY_PATH"
                        if grep -q '^STICKYTODO_IMAGE=' .env; then
                          sed -i "s|^STICKYTODO_IMAGE=.*|STICKYTODO_IMAGE=${FULL_IMAGE}|" .env
                        else
                          echo "STICKYTODO_IMAGE=${FULL_IMAGE}" >> .env
                        fi
                        if grep -q '^TAG=' .env; then
                          sed -i "s|^TAG=.*|TAG=${BUILD_NUMBER}|" .env
                        else
                          echo "TAG=${BUILD_NUMBER}" >> .env
                        fi
                        echo "$REG_PASS" | docker login "$REGISTRY" -u "$REG_USER" --password-stdin
                        export STICKYTODO_IMAGE="${FULL_IMAGE}"
                        export TAG="${BUILD_NUMBER}"
                        docker compose pull api
                        docker compose up -d
                        docker compose ps
                    '''
                }
            }
        }

        stage('Deploy remote') {
            when {
                allOf {
                    expression { return params.DEPLOY }
                    expression { return params.DEPLOY_HOST?.trim() }
                }
            }
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: env.DOCKER_CRED,
                        usernameVariable: 'REG_USER',
                        passwordVariable: 'REG_PASS'
                    ),
                    sshUserPrivateKey(
                        credentialsId: env.SSH_CRED,
                        keyFileVariable: 'SSH_KEY',
                        usernameVariable: 'SSH_USER'
                    )
                ]) {
                    sh '''
                        set -e
                        REMOTE_HOST="${DEPLOY_HOST}"
                        DEPLOY_PATH="${DEPLOY_PATH}"

                        if ! command -v ssh >/dev/null 2>&1; then
                          apt-get update -qq && apt-get install -y -qq openssh-client
                        fi

                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                          "$SSH_USER@$REMOTE_HOST" "mkdir -p '$DEPLOY_PATH'"

                        scp -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                          server/docker-compose.yml "$SSH_USER@$REMOTE_HOST:$DEPLOY_PATH/docker-compose.yml"

                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                          "$SSH_USER@$REMOTE_HOST" "
                            test -f '$DEPLOY_PATH/.env' || {
                              echo 'ERROR: missing $DEPLOY_PATH/.env on deploy server'
                              exit 1
                            }
                          "

                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                          "$SSH_USER@$REMOTE_HOST" \
                          "REGISTRY='$REGISTRY' REG_USER='$REG_USER' REG_PASS='$REG_PASS' FULL_IMAGE='$FULL_IMAGE' BUILD_NUMBER='$BUILD_NUMBER' DEPLOY_PATH='$DEPLOY_PATH' bash -s" <<'REMOTE'
set -e
cd "$DEPLOY_PATH"
if grep -q '^STICKYTODO_IMAGE=' .env; then
  sed -i "s|^STICKYTODO_IMAGE=.*|STICKYTODO_IMAGE=${FULL_IMAGE}|" .env
else
  echo "STICKYTODO_IMAGE=${FULL_IMAGE}" >> .env
fi
if grep -q '^TAG=' .env; then
  sed -i "s|^TAG=.*|TAG=${BUILD_NUMBER}|" .env
else
  echo "TAG=${BUILD_NUMBER}" >> .env
fi
echo "$REG_PASS" | docker login "$REGISTRY" -u "$REG_USER" --password-stdin
export STICKYTODO_IMAGE="${FULL_IMAGE}"
export TAG="${BUILD_NUMBER}"
docker compose pull api
docker compose up -d
docker compose ps
REMOTE
                    '''
                }
            }
        }

        stage('Smoke test local') {
            when {
                allOf {
                    expression { return params.DEPLOY }
                    expression { return !params.DEPLOY_HOST?.trim() }
                }
            }
            steps {
                sh '''
                    set -e
                    for i in $(seq 1 15); do
                      if docker exec stickytodo-api curl -fsS http://127.0.0.1:8080/health | grep -q healthy; then
                        echo "Smoke OK (local)"
                        exit 0
                      fi
                      sleep 3
                    done
                    docker logs stickytodo-api --tail 100 || true
                    exit 1
                '''
            }
        }

        stage('Smoke test remote') {
            when {
                allOf {
                    expression { return params.DEPLOY }
                    expression { return params.DEPLOY_HOST?.trim() }
                }
            }
            steps {
                withCredentials([sshUserPrivateKey(
                    credentialsId: env.SSH_CRED,
                    keyFileVariable: 'SSH_KEY',
                    usernameVariable: 'SSH_USER'
                )]) {
                    sh '''
                        set -e
                        REMOTE_HOST="${DEPLOY_HOST}"
                        PORT=5199

                        if ! command -v ssh >/dev/null 2>&1; then
                          apt-get update -qq && apt-get install -y -qq openssh-client
                        fi

                        for i in $(seq 1 15); do
                          if ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                            "$SSH_USER@$REMOTE_HOST" \
                            "curl -fsS http://127.0.0.1:${PORT}/health" | grep -q healthy; then
                            echo "Smoke OK on $REMOTE_HOST:${PORT}"
                            exit 0
                          fi
                          sleep 3
                        done
                        ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
                          "$SSH_USER@$REMOTE_HOST" "docker logs stickytodo-api --tail 100" || true
                        exit 1
                    '''
                }
            }
        }
    }

    post {
        always {
            deleteDir()
        }
    }
}
