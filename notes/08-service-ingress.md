# 08. Service · Ingress

> **한 줄 요약**: Deployment는 Pod를 띄우고, Service는 Pod 묶음에 고정 주소를 주고, Ingress는 외부 요청을 URL별로 Service에 나눈다. Ingress는 **규칙 문서**일 뿐이고, 실제로 일하는 건 **Ingress Controller**(평범한 Deployment)다.

## 개념

### Deployment vs Service vs Ingress

세 가지는 **역할이 완전히 다르고, 서로 이어져서** 하나의 흐름을 만든다.

| 리소스 | 역할 | 비유 (식당) |
|---|---|---|
| Deployment | 앱 Pod를 **띄우고 유지**한다 | 요리사를 고용하고, 아프면 대체 인력 투입 |
| Service | Pod 묶음에 **고정된 주소**를 준다 | 주방 대표 전화번호 (요리사가 바뀌어도 번호는 같음) |
| Ingress | 외부 요청을 **URL별로 Service에 나눈다** | 입구 안내판: "/pizza는 피자 주방, /pasta는 파스타 주방" |

```
사용자: http://shop.com/order
   │
   ▼
[Ingress] (L7)      "/order → order-svc:80"        ← 경로를 보고 어느 Service인지 결정
   │  (Ingress Controller가 실제로 전달)
   ▼
[Service]           order-svc (ClusterIP 10.96.1.5:80 → targetPort 8080)
   │  selector: app=order                           ← 라벨로 Pod를 찾아 분산 (L4)
   ▼
[Pod] [Pod] [Pod]   app=order, 8080 포트에서 Spring Boot 실행
   ▲
[Deployment]        order (replicas: 3, template labels: app=order)   ← Pod를 만들고 유지
```

| | Deployment | Service | Ingress |
|---|---|---|---|
| Pod를 만드나 | ✅ (ReplicaSet을 거쳐) | ❌ | ❌ |
| 자기 자신이 실행되나 | ❌ (Pod가 실행됨) | ❌ (iptables 규칙일 뿐) | ❌ (규칙 문서일 뿐, Controller가 실행) |
| 무엇을 가리키나 | 자기가 만든 Pod | **라벨**로 Pod 선택 | **이름**으로 Service 지정 |
| 보는 정보 | 이미지, replicas, env, 리소스 | IP, 포트 | 도메인(host), URL 경로 |
| 네트워크 계층 | - | L4 (IP + 포트) | L7 (HTTP 경로, 도메인) |
| 외부 노출 | ❌ | NodePort/LoadBalancer로 가능 | ✅ (주 목적) |
| 없으면 | Pod가 죽으면 끝 | Pod IP가 계속 바뀌어 접속 불가 | 서비스마다 외부 입구를 따로 만들어야 함 |

- 이미 떠 있는 Pod에 Service를 붙이는 `k expose`는 [01. kubectl](01-kubectl.md) 참고.

### Ingress 리소스 (`kind: Ingress`)

`kind: Ingress`는 **"이 YAML은 Ingress 리소스다"**라는 선언이다. 앞에서 말한 **규칙 문서(안내판)**를 만드는 것. 이 YAML을 `apply`하면 API 서버에 규칙이 저장되고, Ingress Controller(traefik, nginx 등)가 그 규칙을 읽어서 실제로 트래픽을 나눠 준다.

`kind`는 Pod, Deployment, Service처럼 **"어떤 종류의 리소스를 만들지"**를 정하는 필드다.

```yaml
apiVersion: networking.k8s.io/v1    # Ingress가 속한 API 그룹/버전
kind: Ingress                       # 리소스 종류: Ingress (규칙 문서)
metadata:
  name: minimal-ingress             # 이 규칙의 이름
spec:
  ingressClassName: nginx-example   # 어떤 Controller가 처리할지 (IngressClass 이름)
  rules:
  - http:                           # host가 없음 → 모든 도메인에 적용 (describe에서 *)
      paths:
      - path: /testpath             # 이 경로로 들어오면
        pathType: Prefix            # /testpath로 "시작하는" 모든 경로 (/testpath/a 포함)
        backend:
          service:
            name: test              # test Service로
            port:
              number: 80
```

- 💡 `pathType`: `Prefix`(접두사 일치), `Exact`(정확히 일치), `ImplementationSpecific`(Controller에 맡김).
- 💡 명령형으로 빠르게 (경로 끝에 `*`를 붙이면 `Prefix`, 없으면 `Exact`):

```bash
k create ingress shop --class=nginx \
  --rule="shop.com/order*=order-svc:80" \
  --annotation nginx.ingress.kubernetes.io/rewrite-target=/
```

### Ingress Controller

**Ingress 규칙을 읽고 실제로 트래픽을 나눠 주는 프로그램(Pod)**이다.

| | 무엇 | 비유 |
|---|---|---|
| Ingress (`kind: Ingress`) | "이 도메인/경로는 이 Service로"라는 **규칙 문서** | 건물 안내판 |
| Ingress Controller | 그 규칙을 읽고 **실제로 요청을 전달하는 Pod** (nginx 등) | 안내 데스크 직원 |

**Controller가 없으면 Ingress를 만들어도 아무 일도 일어나지 않는다.** 안내판만 붙어 있고 안내할 직원이 없는 상태. Kubernetes에는 Controller가 기본으로 설치돼 있지 않아서 따로 설치해야 한다.

```
사용자
  │  http://shop.com/order
  ▼
Ingress Controller Pod (nginx)      ← Ingress 규칙을 읽어 nginx 설정으로 변환
  │  "/order는 order-svc로 보내라" (Ingress 규칙)
  ▼
Service: order-svc
  ▼
Pod: order-api
```

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  ingressClassName: nginx           # ← 어떤 Controller가 처리할지
  rules:
  - host: shop.com
    http:
      paths:
      - path: /order
        pathType: Prefix
        backend:
          service:
            name: order-svc
            port:
              number: 80
```

#### Controller는 왜 Deployment를 조회해서 찾나

Kubernetes에는 **`kind: IngressController` 같은 전용 리소스가 없기** 때문이다. Ingress Controller는 **평범한 앱 하나**이고, 다른 앱처럼 Deployment(또는 DaemonSet)로 띄운다.

```bash
k get ingresscontroller
# error: the server doesn't have a resource type "ingresscontroller"    ← 이런 리소스는 없음
```

내 Spring Boot 앱과 똑같은 구조다.

| | 내 Spring Boot 앱 | Ingress Controller (traefik) |
|---|---|---|
| 정체 | 컨테이너 이미지 `order-api` | 컨테이너 이미지 `traefik` |
| 띄우는 방법 | Deployment | **Deployment** (또는 DaemonSet) |
| 외부 입구 | Service | Service (NodePort/LoadBalancer) |
| 하는 일 | 주문 처리 | **Ingress 규칙을 읽어서 요청을 Service로 전달** |

차이는 **하는 일**뿐이다. traefik은 시작하면 API 서버에 "Ingress 리소스 목록 주고, 바뀌면 알려 줘"라고 요청한다. 받은 규칙대로 자기 안의 프록시(라우팅 표)를 설정하고, 들어오는 요청을 나눠 준다.

```
API 서버 ──(Ingress 규칙 전달)──▶ traefik Pod
                                    │ 라우팅 표: /wear → wear-service
사용자 요청 ──────────────────────▶ traefik Pod ──▶ wear-service ──▶ Pod
```

- **"Controller"라는 이름의 의미**: Kubernetes에서 Controller는 **"리소스를 지켜보다가, 거기 적힌 대로 실제 상태를 맞추는 프로그램"**을 말한다.

### `rewrite-target`

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: critical-ingress
  namespace: critical-space
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
  - http:
      paths:
      - backend:
          service:
            name: pay-service
            port:
              number: 8282
        path: /pay
        pathType: Prefix
```

`rewrite-target`은 Ingress Controller가 **요청 URL의 경로를 바꿔서 Service에 전달**하게 하는 설정이다.

왜 필요한가: pay 앱은 보통 **자기 경로를 `/`로** 만들어 둔다. `/pay`라는 경로가 있다는 걸 앱은 모른다.

```
rewrite가 없으면
사용자 ── GET /pay ──▶ Ingress ── GET /pay ──▶ pay-service
                                               "나는 /만 있는데? /pay는 몰라" → 404

rewrite-target: / 가 있으면
사용자 ── GET /pay ──▶ Ingress ── GET / ──▶ pay-service
                    (경로를 /로 바꿈)      "/ 요청이네" → 200 ✅
```

Ingress는 `/pay`라는 경로로 **어느 Service로 보낼지 고르기만** 하고, 앱에 전달할 때는 그 경로를 떼어 낸다. 우체국에서 "서울시 강남구"를 보고 강남 지점으로 보낸 다음, 지점 안에서는 "강남구" 부분을 빼고 배달하는 것과 비슷하다.

- 💡 이 annotation은 **ingress-nginx 전용**이다. Traefik이라면 Middleware(StripPrefix 등)로 같은 일을 한다.

## 🧪 랩 오답

### [Ingress] Ingress Controller는 어느 네임스페이스에 배포돼 있나?

- **보기**: `ingress-nginx` / `traefik` / `kube-system` / `default`
- **헷갈린 점**: 이 랩의 기존 버전 정답은 `ingress-nginx`였다. 그런데 보기에 `traefik`이 있다. ingress-nginx 유지보수가 끝난 뒤 KodeKloud가 랩을 Traefik으로 바꿨을 수도 있으니, **아래 명령으로 꼭 확인하고 고른다.**

```bash
k get deploy -A | grep -i -E 'ingress|traefik'
# ingress-nginx   ingress-nginx-controller   1/1   ...
#       ↑ 첫 번째 열이 네임스페이스

k get po -A | grep -i -E 'ingress|traefik'    # 혹은 Pod로 찾기
```

- **확인 요령**:
  - `-A`(모든 네임스페이스)로 검색하면 **첫 번째 열(NAMESPACE)**이 답이다.
  - `kube-system`과 `default`는 함정 보기인 경우가 많다. Ingress Controller는 보통 **자기 이름의 네임스페이스**에 따로 설치한다.

### [Ingress] 네임스페이스·Pod 이름은 마음대로 지을 수 있는데, 그게 Ingress Controller인지 어떻게 장담하나?

**이름만으로는 장담할 수 없다.** 시험과 랩에서는 관례대로 이름을 붙이니까 이름으로 찾아도 대부분 맞지만, 확실히 하려면 **실제로 무엇을 실행하고 무엇을 하는지**를 봐야 한다.

증거가 강한 순서:

1. **실행 중인 이미지 확인 (가장 확실)**: 이름은 마음대로 지어도, **실제로 돌아가는 프로그램은 이미지가 결정**한다.

   ```bash
   k get deploy traefik -n traefik -o jsonpath='{..image}{"\n"}'
   # traefik:v3.x            ← Traefik 프로그램이 실행 중

   k get deploy traefik -n traefik -o jsonpath='{..args}{"\n"}'
   # [..."--providers.kubernetesingress"...]    ← Ingress를 읽도록 설정됨
   ```

   이름이 `my-app`이어도 이미지가 `traefik`이나 `ingress-nginx/controller`라면 Controller다.

2. **IngressClass 확인**: IngressClass는 "이 클래스는 어떤 Controller가 처리한다"는 등록 정보다.

   ```bash
   k get ingressclass
   # NAME      CONTROLLER
   # traefik   traefik.io/ingress-controller    ← 처리하는 Controller 식별자
   ```

   Controller 프로그램은 시작할 때 "나는 `traefik.io/ingress-controller`다"라고 자기 식별자를 갖고 있다. 그래서 이 값과 일치하는 IngressClass의 Ingress만 처리한다.

3. **권한(RBAC) 확인**: Controller는 Ingress를 읽어야 하므로 **클러스터 전체의 Ingress를 조회할 권한**이 있어야 한다.

### [Ingress] `rewrite-target`이 뭔가?

- **상황**: `critical-space` 네임스페이스의 `critical-ingress`에 `nginx.ingress.kubernetes.io/rewrite-target: /` annotation이 붙어 있다.
- **답**: 위 개념의 [`rewrite-target`](#rewrite-target) 참고. `/pay`로 들어온 요청을 pay-service에는 `/`로 바꿔서 전달한다.
