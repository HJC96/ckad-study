# 04. Secret · 리소스 · 보안 설정

> **한 줄 요약**: Secret은 `data`엔 base64, `stringData`엔 평문. 메모리는 `Mi`/`Gi`. capability는 컨테이너의 securityContext에서 `add`. 쓸 일 없는 SA 토큰은 끈다.

## 개념

### Secret: `data` vs `stringData`

**`data`에는 base64로 인코딩한 값을 넣고, `stringData`에는 평문을 그대로 넣는다.** 저장될 때는 둘 다 결국 같은 모양(base64)이 된다.

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: db-secret
type: Opaque
data:
  password: cGFzc3dvcmQxMjM=     # ← "password123"을 직접 base64로 바꿔서 넣음
```

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: db-secret
type: Opaque
stringData:
  password: password123          # ← 평문 그대로. Kubernetes가 알아서 base64로 바꿔 저장
```

- 💡 base64는 암호화가 아니라 인코딩이다. `echo cGFzc3dvcmQxMjM= | base64 -d`로 누구나 되돌릴 수 있다.
- 💡 직접 인코딩할 땐 `echo -n 'password123' | base64`. `-n`을 빼면 줄바꿈까지 인코딩된다.
- 💡 시험에선 명령형이 제일 빠르다(base64 자동):

```bash
k create secret generic db-secret \
  --from-literal=DB_Host=sql01 \
  --from-literal=DB_User=root \
  --from-literal=DB_Password=password123
```

### Secret의 `type`

`type`은 **Secret의 용도를 표시하는 필드**다. 용도에 따라 **반드시 들어가야 하는 key**가 정해져 있고, Kubernetes가 그걸 검사한다. 생략하면 `Opaque`(일반용).

| type | 용도 | 필수 key | 만드는 명령 |
|---|---|---|---|
| `Opaque` (생략 시 기본값) | 아무 key-value나 자유롭게 | 없음 | `k create secret generic` |
| `kubernetes.io/basic-auth` | 아이디/비밀번호 | `username` 또는 `password` | - |
| `kubernetes.io/tls` | TLS 인증서 (Ingress HTTPS 등) | `tls.crt`, `tls.key` | `k create secret tls` |
| `kubernetes.io/dockerconfigjson` | 비공개 이미지 저장소 로그인 | `.dockerconfigjson` | `k create secret docker-registry` |
| `kubernetes.io/service-account-token` | ServiceAccount 토큰 | (자동으로 채워짐) | (dashboard-token 같은 것) |

- 💡 그래서 `type: kubernetes.io/basic-auth`인데 key가 `DB_Host`, `DB_User`, `DB_Password`뿐이면 `username`/`password`가 없어서 생성이 거부된다. 일반 설정값이면 type을 생략(Opaque)하면 된다.

### 메모리 단위: `10Mi`는 뭔가

`10Mi` = 10 메비바이트 ≈ 10MB. Pod의 `resources`에 쓰는 메모리 크기 단위다.

| 표기 | 이름 | 크기 |
|---|---|---|
| `Ki` | 키비바이트 | 1,024 바이트 |
| `Mi` | 메비바이트 | 1,024 × 1,024 = **1,048,576 바이트** |
| `Gi` | 기비바이트 | 1,024 Mi |
| `M` | 메가바이트 | 1,000,000 바이트 |
| `G` | 기가바이트 | 1,000 M |

- `i`가 붙으면 1024 단위, 없으면 1000 단위. 그래서 `10Mi`(약 10.49MB)가 `10M`보다 조금 크다.
- 실무와 시험에서는 거의 항상 `Mi`, `Gi`를 쓴다.
- 💡 소문자 `m`은 "밀리(1/1000)"다. CPU의 `500m`(=0.5코어)는 맞지만, 메모리에 `100m`이라고 쓰면 0.1바이트가 된다.

```yaml
resources:
  requests:
    memory: "10Mi"
    cpu: "250m"
  limits:
    memory: "20Mi"
```

### Capability: `SYS_TIME`은 뭔가

- Linux는 root의 권한을 **수십 개의 작은 권한(capability)**으로 쪼개 뒀다. 그래서 root 전체 권한을 주지 않고 **필요한 권한만 골라서** 줄 수 있다.
- `SYS_TIME` = **시스템 시계(시간)를 바꿀 수 있는 권한**.

```bash
date -s "2030-01-01 00:00:00"    # SYS_TIME이 없으면 Operation not permitted
```

- 컨테이너는 root로 실행돼도 기본적으로 이 권한이 없다. 시간은 **노드 전체가 공유하는 자원**이라, 컨테이너 하나가 바꾸면 같은 노드의 다른 Pod까지 영향을 받기 때문이다.

| 이름 | 허용하는 일 |
|---|---|
| `SYS_TIME` | 시스템 시간 변경 |
| `NET_ADMIN` | 네트워크 설정 변경 (라우팅, iptables 등) |
| `NET_BIND_SERVICE` | 1024 미만 포트 사용 |

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: ubuntu-sleeper
spec:
  securityContext:
    runAsUser: 1010              # Pod 전체의 기본값 (Linux UID)
  containers:
  - name: ubuntu
    image: ubuntu
    command: ["sleep", "4800"]
    securityContext:
      runAsUser: 0               # 컨테이너 레벨이 Pod 레벨보다 우선
      capabilities:
        add: ["SYS_TIME", "NET_ADMIN"]
```

- 💡 ⚠️ `capabilities`는 **컨테이너의 `securityContext`에만** 쓸 수 있다. Pod 레벨(`spec.securityContext`)에 쓰면 에러. `runAsUser`는 두 곳 다 되고, 컨테이너 쪽이 이긴다.
- 💡 이미 떠 있는 Pod의 securityContext는 바로 수정이 안 된다 → [01. kubectl](01-kubectl.md)의 `replace --force` 흐름으로.
- `runAsUser`는 Linux 사용자(UID)가 맞다. RBAC의 User와는 다른 것 → [11. kubeconfig · RBAC](11-kubeconfig-rbac.md)

### `automountServiceAccountToken: false`

**Pod에 ServiceAccount 토큰을 자동으로 넣지 말라**는 설정이다. ServiceAccount에도, Deployment(정확히는 Pod 템플릿)에도 둘 다 쓸 수 있다.

기본 동작: Pod를 만들면 Kubernetes가 ServiceAccount 토큰을 **자동으로 파일로 넣어 준다.**

```bash
k exec <pod> -- ls /var/run/secrets/kubernetes.io/serviceaccount/
# ca.crt  namespace  token
```

이 토큰이 있으면 Pod 안에서 API 서버를 호출할 수 있다. 대부분의 앱(Spring Boot, nginx 등)은 API 서버를 쓰지 않으니 **필요 없는 열쇠를 들고 있는 셈**이다. 앱이 해킹당하면 이 토큰도 같이 털린다. 그래서 끄는 게 보안상 좋다.

설정 위치는 두 곳:

```yaml
# 1. ServiceAccount에 설정 → 이 SA를 쓰는 모든 Pod가 기본으로 마운트하지 않음
apiVersion: v1
kind: ServiceAccount
metadata:
  name: app-sa
automountServiceAccountToken: false     # ← 최상위 (spec 없음)
```

```yaml
# 2. Pod에 설정 → 이 Pod만. Deployment라면 Pod 템플릿 안에 쓴다
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels: {app: web}
  template:
    metadata:
      labels: {app: web}
    spec:
      serviceAccountName: app-sa
      automountServiceAccountToken: false
      containers:
      - name: web
        image: nginx
```

- 💡 둘 다 설정돼 있으면 Pod 쪽 설정이 우선한다.

### Deployment에 ServiceAccount 붙이기

메모: "deployment에 serviceaccount 세팅 됨"

- Deployment 자체가 아니라 **Pod 템플릿**(`spec.template.spec.serviceAccountName`)에 넣는다.

```bash
k set serviceaccount deploy web-dashboard dashboard-sa    # 💡 명령형
# 또는 k edit deploy web-dashboard → spec.template.spec.serviceAccountName: dashboard-sa
```

- 💡 토큰이 필요하면 `k create token dashboard-sa`. 요즘 버전(1.24+)은 SA를 만들어도 토큰 Secret이 자동으로 생기지 않는다.

## 🧪 랩 오답

아직 없음. 새 오답은 [템플릿](../README.md#오답-추가하는-법)대로 여기에 추가.
