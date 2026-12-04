# 09. NetworkPolicy

> **한 줄 요약**: `spec.podSelector`는 정책을 **적용할 Pod**, `from`/`to`는 **상대방**. `ports`가 있으면 그 포트만 열린다(ping도 막힘). Egress는 `to:`를 쓰고, DNS(53)도 열어 줘야 한다.

## 개념

### `policyTypes`: Ingress / Egress

`policyTypes: [Ingress]`는 NetworkPolicy가 **이 Pod로 "들어오는" 트래픽을 통제한다**는 뜻이다.

| policyTypes | 통제하는 방향 | 질문 |
|---|---|---|
| `Ingress` | **들어오는** 트래픽 | "누가 나한테 접속할 수 있나?" |
| `Egress` | **나가는** 트래픽 | "나는 어디로 접속할 수 있나?" |

⚠️ **Ingress 리소스와는 전혀 다른 것이다.** 이름이 같아서 많이 헷갈린다.

| | 무엇 |
|---|---|
| `kind: Ingress` | 외부 HTTP 요청을 도메인/경로별로 Service에 연결하는 **리소스** (nginx 같은 L7 라우터) → [08. Service · Ingress](08-service-ingress.md) |
| NetworkPolicy의 `Ingress` | 그냥 **"들어오는 방향"**이라는 뜻의 단어 |

### 정책은 화이트리스트

- 정책에 적힌 것만 허용되고, 나머지는 전부 차단된다.
- `ports:`가 **있으면 그 포트만**, **없으면 전부** 허용.

### ping의 함정

**ping은 ICMP라는 별도 프로토콜이라 포트 개념이 없다.** 정책이 TCP 8080만 열었다면, 허용된 Pod라도 ping은 막힌다.

```
internal ──TCP 8080──▶ payroll   ✅
internal ──ping(ICMP)─▶ payroll   ❌  (포트 조건에 안 맞음)
external ──무엇이든───▶ payroll   ❌  (From 조건에 안 맞음)
```

### 💡 덧붙임: `from`/`to` 안의 AND vs OR (단골 함정)

```yaml
# 한 항목(- 하나) 안에 두 selector → AND
# "team=a 네임스페이스에 있는 app=web Pod"
ingress:
- from:
  - namespaceSelector:
      matchLabels: {team: a}
    podSelector:
      matchLabels: {app: web}
```

```yaml
# 별도 항목(- 두 개) → OR
# "team=a 네임스페이스의 모든 Pod" 또는 "(같은 네임스페이스의) app=web Pod"
ingress:
- from:
  - namespaceSelector:
      matchLabels: {team: a}
  - podSelector:
      matchLabels: {app: web}
```

## 🧪 랩 오답

### [NetworkPolicy] payroll Pod에 걸린 정책 해석 — External 보기 두 개를 골라서 ❌

- **정답**: "Internal POD can access port 8080 on Payroll POD"
- **내 답**: External로 시작하는 보기 두 개 ❌
- **describe 해석**:

  ```
  PodSelector: name=payroll         ← 대상: payroll Pod
  Allowing ingress traffic:         ← 들어오는 트래픽 중 이것만 허용
    To Port: 8080/TCP               ←   TCP 8080 포트로
    From:
      PodSelector: name=internal    ←   internal Pod에서 오는 것만
  Policy Types: Ingress
  ```

  → **"internal Pod → payroll Pod의 TCP 8080"만 허용, 나머지 들어오는 트래픽은 전부 차단.**

| 보기 | 결과 | 이유 |
|---|---|---|
| External POD can access port 8080 | ❌ | external은 `From`에 없음 |
| External POD can ping | ❌ | external은 `From`에 없음 |
| **Internal POD can access port 8080** | ✅ | `From` + `To Port` 모두 일치 |
| Internal POD can ping | ❌ | **ping은 TCP 8080이 아님** |

- **다음엔**: `ports`가 있는지부터 본다. 있으면 그 포트/프로토콜 말고는 전부(ping 포함) 막힌다. `ports:`를 아예 안 썼다면 internal Pod는 모든 포트와 ping까지 허용됐을 것.

### [NetworkPolicy] internal Pod의 Egress 정책 — 내가 쓴 YAML에서 틀린 곳 3군데

- **문제**: internal Pod가 payroll(8080)과 mysql(3306)으로만 나갈 수 있게 하는 정책.
- **틀린 곳**:

| # | 위치 | 문제 |
|---|---|---|
| 1 | `egress:` 아래 `- from:` | Egress에는 **`to:`**를 쓴다. `from:`은 Ingress용 |
| 2 | 아래쪽 `spec.podSelector` | **정책을 적용할 Pod**(나가는 쪽)를 고르는 곳. `internal` 하나만 들어가야 한다 |
| 3 | `name:` 아래 `- external` 리스트 | `matchLabels`의 값은 **문자열 하나**만 된다. 리스트는 에러 |

- **고친 버전**:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: internal-policy
  namespace: default
spec:
  podSelector:
    matchLabels:
      name: internal          # ← 정책 대상: internal Pod
  policyTypes:
  - Egress
  egress:
  - to:                       # ← from이 아니라 to
    - podSelector:
        matchLabels:
          name: payroll
    ports:
    - port: 8080
      protocol: TCP
  - to:
    - podSelector:
        matchLabels:
          name: mysql
    ports:
    - port: 3306
      protocol: TCP
  - ports:                    # DNS는 목적지 제한 없이 허용
    - port: 53
      protocol: UDP
    - port: 53
      protocol: TCP
```

- 💡 DNS(53)를 여는 이유: Egress를 막으면 DNS 조회도 막혀서 `mysql` 같은 Service **이름**으로 접속할 수 없게 된다.
- 💡 값 여러 개 중 하나를 고르고 싶으면 `matchLabels` 대신 `matchExpressions`의 `In`을 쓴다:

```yaml
podSelector:
  matchExpressions:
  - key: name
    operator: In
    values: [payroll, mysql]
```
