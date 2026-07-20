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
            name: 'DEPLOY_PATH',
            defaultValue: '/opt/stickytodo',
            description: 'Thư mục chứa docker-compose.yml + .env trên máy chạy Jenkins (docker.sock)'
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
                    # Jenkins runs in Docker with a named volume for JENKINS_HOME.
                    # Plain -v "$PWD":... is resolved on the Docker *host* and is empty.
                    # --volumes-from shares the Jenkins container mounts instead.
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

        stage('Deploy') {
            when {
                expression { return params.DEPLOY }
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
                          echo "WARNING: created $DEPLOY_PATH/.env from example — set POSTGRES_PASSWORD and JWT_KEY before relying on this deploy"
                        fi

                        echo "$REG_PASS" | docker login "$REGISTRY" -u "$REG_USER" --password-stdin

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

                        # Jenkins image often has docker CLI without the Compose v2 plugin.
                        if ! docker compose version >/dev/null 2>&1; then
                          echo "Installing Docker Compose v2 CLI plugin..."
                          mkdir -p /usr/local/lib/docker/cli-plugins
                          curl -fsSL \
                            "https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64" \
                            -o /usr/local/lib/docker/cli-plugins/docker-compose
                          chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
                          docker compose version
                        fi

                        # Compose auto-loads ./.env from the project dir — do not `source` it.
                        export STICKYTODO_IMAGE="${FULL_IMAGE}"
                        export TAG="${BUILD_NUMBER}"

                        docker compose pull api
                        docker compose up -d
                        docker compose ps
                    '''
                }
            }
        }

        stage('Smoke test') {
            when {
                expression { return params.DEPLOY }
            }
            steps {
                sh '''
                    set -e
                    # Hit health from inside the API container (127.0.0.1 from Jenkins
                    # container is not the host port publish).
                    for i in $(seq 1 15); do
                      if docker exec stickytodo-api curl -fsS http://127.0.0.1:8080/health | grep -q healthy; then
                        echo "Smoke OK"
                        exit 0
                      fi
                      sleep 3
                    done

                    echo "Smoke test failed"
                    docker logs stickytodo-api --tail 100 || true
                    exit 1
                '''
            }
        }
    }

    post {
        always {
            // Only dangling images — never prune -af (would delete Harbor / stack images)
            sh 'docker image prune -f || true'
            deleteDir()
        }
    }
}
