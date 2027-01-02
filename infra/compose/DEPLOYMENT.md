# Xpense 双环境 CI/CD 部署（GHCR）

## 结构与约定

- GitHub Actions：PR 与 feature 分支运行 CI；main 推送通过 CI 后构建镜像并部署测试环境。
- `Deploy production` 仅允许在 main 手动触发，输入测试工作流 Summary 中的完整发布 ID（提交 SHA-运行 ID-尝试次数）。服务器还会检查该发布的测试成功标记。服务器固定 API、Web 和迁移镜像的三个 digest，不重新构建正式版本。
- Ubuntu 24.04 + Docker Engine/Compose，当前构建平台为 `linux/amd64`；先检查 `uname -m` 是否为 x86_64。若为 ARM，调整构建平台后再发布。
- PostgreSQL 18 共用一个实例，两套应用分别拥有独立数据库、角色、Docker 网络及日志卷。应用 Web 端仅监听宿主机 127.0.0.1:8081（测试）与 8082（正式），数据库和 API 不发布公网端口。
- 部署脚本需要 Bash、curl、flock（Ubuntu 的 util-linux）、Docker Compose、Buildx、Python 3。首次部署及数据库恢复必须由操作人员明确执行；工作流更新应用时自动执行迁移。
- 当前测试通过标记仅表示迁移、启动和 HTTP 健康检查成功，正式发布前仍须人工验收业务功能。

## 1. 服务器初始化（首次）

服务器专用部署用户需拥有 `/opt/xpense` 的读写权限和 Docker 操作权限；Docker 权限等同高权限，不应授予不可信用户。建议使用 SSH 密钥而非密码，确认主机密钥指纹。以下命令应在确定服务器为目标机器后执行，并替换占位内容：

```bash
uname -m
docker compose version
sudo install -d -m 700 -o "$(id -un)" -g "$(id -gn)" /opt/xpense
cd /opt/xpense
umask 077
mkdir -p database test production releases backups bin
```

从本仓库通过可信 SSH/SCP 上传以下文件（Actions 只传发布编号，部署配置更新时由管理员重新安装，不必在服务器 clone 项目）：

| 仓库路径 | 服务器路径 |
| --- | --- |
| scripts/deploy/{gateway,deploy,storage,backup,rollback}.sh、scripts/deploy/retention.py | /opt/xpense/bin/（保留原文件名） |
| infra/compose/compose.prod.yaml | /opt/xpense/bin/compose.prod.yaml |
| infra/compose/compose.database.yaml | /opt/xpense/database/compose.yaml |
| infra/compose/database.env.example | /opt/xpense/database/.env |
| infra/compose/production.env.example（两份） | /opt/xpense/test/.env、/opt/xpense/production/.env |
| infra/compose/nginx/host.conf.example | 作为宿主机 Nginx 站点配置的模板 |

编辑三个 .env 文件并赋予 600 权限。分别使用 `openssl rand -hex 32` 生成数据库密码和 JWT 密钥，使用两次 `openssl rand -base64 32` 生成不同的隐私密钥。两套环境的密钥不能共用；密钥及数据库备份应加密保存到服务器外。不要把任何生产 .env 或私钥提交到 GitHub。
首次管理员四项引导配置必须全部填写或全部不填，首次成功初始化后移除四项，避免后续恢复已停用的初始化管理员。AI 配置按需填写；生产 `WEB_ORIGIN` 必须使用实际 HTTPS 域名。

## 2. 启动共享数据库并建立账号

```bash
cd /opt/xpense/database
docker compose --env-file .env -f compose.yaml up -d --wait postgres
# 下列命令默认 POSTGRES_USER=xpense_admin；密码使用对应应用 .env 中的 DB_PASSWORD。
docker compose --env-file .env -f compose.yaml exec postgres createuser -U xpense_admin --pwprompt xpense_test
docker compose --env-file .env -f compose.yaml exec postgres createuser -U xpense_admin --pwprompt xpense_prod
docker compose --env-file .env -f compose.yaml exec postgres createdb -U xpense_admin -O xpense_test xpense_test
docker compose --env-file .env -f compose.yaml exec postgres createdb -U xpense_admin -O xpense_prod xpense_prod
docker compose --env-file .env -f compose.yaml exec postgres psql -U xpense_admin -d postgres -v ON_ERROR_STOP=1 \
  -c 'REVOKE CONNECT ON DATABASE xpense_test FROM PUBLIC' \
  -c 'REVOKE CONNECT ON DATABASE xpense_prod FROM PUBLIC'
```

角色默认不是超级用户；不要使用数据库管理员账号连接应用。初始化仅需一次，不要在已有数据的数据库上重建角色或卷。应用数据库 URL 由部署配置按环境拼接，DB_PASSWORD 需为随机十六进制字符串，避免 URL 转义歧义。

## 3. 镜像仓库与 SSH

在服务器上把小写仓库名（例如 ghcr.io/owner/xpense，不含镜像后缀）单独一行写入 /opt/xpense/repository。确认 172.29.81.0/24、172.29.82.0/24 与已有网络不冲突。

在 GitHub Settings → Environments 建立 test 和 production，都只允许 main 分支。每个环境分别配置 SERVER_HOST、SERVER_USER、SERVER_SSH_KNOWN_HOSTS 三个密钥及变量 PUBLIC_ORIGIN（与相应 WEB_ORIGIN 一致的 HTTPS 域名，末尾不加斜杠，测试用本机隧道时留空）。测试环境仅配置 TEST_SERVER_SSH_KEY，正式环境仅配置 PROD_SERVER_SSH_KEY。正式环境建议启用审批。不得在仓库级放置同名私钥。

两把独立公钥在部署用户的 authorized_keys 中分别绑定以下强制命令。请替换公钥占位符，不给这两把密钥额外的 Shell 登录权限。部署用户应禁用密码登录和用户自定义 SSH 环境变量。

```text
restrict,command="/bin/bash /opt/xpense/bin/gateway.sh test" ssh-ed25519 TEST_PUBLIC_KEY
restrict,command="/bin/bash /opt/xpense/bin/gateway.sh production" ssh-ed25519 PRODUCTION_PUBLIC_KEY
```

服务器部署用户使用 GitHub classic PAT（仅 read:packages，账号需有镜像读取权限）登录 GHCR，交互式输入令牌：

```bash
docker login ghcr.io -u YOUR_GITHUB_USERNAME
```

首次镜像发布后，确认对应 GHCR package 继承仓库访问权限。若广州服务器无法稳定访问 GHCR，先解决连通性或将镜像发布/拉取统一切换至 TCR；不要把令牌放到 URL 或脚本中。
GitHub 托管 Runner 的出口地址并不固定。配置允许部署的网络路径并限制 SSH 密钥权限；不要将广泛的云厂商地址段视为受信任来源。只有可信提交者才能修改部署工作流；如账户支持，正式环境增加审核和分支保护。测试与正式使用同一部署账号，不能把 GitHub Secrets 授权给不可信工作流。

## 4. 域名及 Nginx

使用独立运维账号通过 SSH 本地转发测试，不需要公开 8081/8082：

```bash
ssh -N -L 8081:127.0.0.1:8081 ADMIN_USER@SERVER_HOST
```

仅用于初次无真实业务数据验证时，将测试 `WEB_ORIGIN` 设置为 `http://localhost:8081`；配置实际域名后更改并重新部署。
宿主机 Nginx 按 host.conf.example 区分两个域名，并在 DNS、备案（如适用）和证书准备完毕后配置 TLS 及 HTTP 跳转。检查 `nginx -t` 后再 reload；正式环境不得使用 HTTP 登录。腾讯云防火墙不开放 4000、5432、5173、8081、8082，只开放所需 SSH 和 Web 入口。Nginx 两层代理已禁用响应缓冲以支持 AI 流式输出。

## 5. 发布和回滚

1. 完成服务器初始化与 Secrets 配置后推送 main。
2. Actions 的 Build and deploy test 工作流生成完整发布 ID，并在测试环境执行迁移、服务启动及健康检查。
3. 验收登录、菜单权限、打印、账单和 AI 功能，手动运行 Deploy production，输入该 ID。
4. 发布失败不做数据库自动回滚；迁移前停服失败会尝试恢复原来运行的服务。迁移开始后失败需检查部署日志、备份及数据库 schema。禁止在不确认兼容性的情况下重新启用旧镜像。

服务器的 `/opt/xpense/{test,production}/current` 记录最后成功部署的版本，successful/ 下记录历史成功版本。手动回滚时使用管理员安装的脚本：

```bash
bash /opt/xpense/bin/rollback.sh production RELEASE_ID --compatible-schema
```

回滚只切换曾成功部署的镜像和 Compose 文件，不回退 migration；必须先确认当前数据库 schema 对旧应用兼容。若不兼容，需要人工制定恢复方案，明确业务数据恢复时间点及丢失范围。

## 6. 每日备份与清理

仅正式库执行定时备份。发布和回滚均不触发备份，若从最近一次成功的定时备份恢复，将丢失该时间点之后的写入。

定时器在北京时间每天 03:00 运行，关机错过时开机后补跑。服务器初始化且两个库已创建后再启用。任务与发布共用锁，等待最多 30 分钟。先在线备份正式库并用 pg_restore -l 校验目录，失败则不清理。正式库保留最近 7 天（168 小时）内的全部备份，不设最低份数。每次清理按文件修改时间判断，超过 168 小时的归档才会被删除。测试库不执行发布前、回滚前、每日或手动备份，已有测试备份不参与自动清理。未通过校验的临时文件不计入保留数量。

仅清理本机项目镜像，测试和正式分别保护最近 2、3 个成功版本，额外保护当前版本、共享镜像和所有容器引用。不会操作 GHCR、数据库卷或发布清单。部署盘使用率达到 80% 或剩余不足 5 GiB 时写入日志预警，低于 2 GiB 时阻止发布。请定期异地保存备份并演练恢复，日志预警不主动发送通知。

先将两个 xpense-maintenance 单元文件复制到服务器同一目录，按实际部署用户修改 service 的 User（默认 xpense-deploy）。在该目录执行以下命令，预览清理范围后再启用定时器。

```bash
sudo -u xpense-deploy bash /opt/xpense/bin/storage.sh --report
sudo install -m 644 xpense-maintenance.service xpense-maintenance.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now xpense-maintenance.timer
systemctl list-timers xpense-maintenance.timer
journalctl -u xpense-maintenance.service -n 50
```

停用定时器可执行 `sudo systemctl disable --now xpense-maintenance.timer`。退出或停用定时器不会恢复已清理的文件。

## 7. 本地验证范围

`python3 scripts/deploy/storage.test.py` 在临时目录中模拟 Docker，校验备份、清理和失败保护。
`bash scripts/deploy/deploy.test.sh` 使用 mock CLI 测试顺序、失败停止、正式版本门槛和兼容回滚，不执行真实迁移。
CI 使用 GitHub Runner 的一次性 PostgreSQL 服务执行真实 migration 和隔离 schema 集成测试，不连接腾讯云业务库。
`bash scripts/deploy/compose.test.sh` 验证实际 Compose 渲染、端口和数据库隔离，不启动容器。
生产部署固定 API 前缀 api，根路径为 React SPA；开发环境仍使用现有 compose.yaml 和 compose.dev.yaml，默认 Web Docker 镜像 target 仍是 runner。
