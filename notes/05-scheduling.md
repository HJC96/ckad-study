# 05. 스케줄링: taint/toleration, nodeAffinity

> **한 줄 요약**: toleration은 "그 노드에 **가도 된다**"는 허락일 뿐이다. 특정 노드로 **보내려면** nodeAffinity(또는 nodeSelector)를 쓴다. 값이 비어 있는 라벨엔 `operator: Exists`.

## 개념

### Taint & Toleration

**Taint는 노드에 붙이는 "출입 제한 표시"다.**

- 노드에 taint가 걸리면, 그 taint를 견딜 수 있다고(toleration) 선언한 Pod만 그 노드에 스케줄된다.
- taint는 `key=value:effect` 형태.
- `NoSchedule` 효과는 toleration이 없는 Pod를 그 노드에 새로 스케줄하지 않는다는 뜻.

| effect | 의미 |
|---|---|
| `NoSchedule` | toleration 없는 Pod는 새로 스케줄하지 않음 |
| `PreferNoSchedule` | 💡 가능하면 스케줄하지 않음 |
| `NoExecute` | 💡 새로 안 받는 것은 물론, 이미 떠 있는 Pod도 쫓아냄 |

```bash
k taint nodes node01 spray=mortein:NoSchedule     # taint 걸기
k taint nodes node01 spray=mortein:NoSchedule-    # 💡 풀기 (끝에 -)
k describe node node01 | grep -i taints           # 💡 확인
```

- `mortein`은 특별한 예약어가 아니라 **그냥 taint의 value**다. 문제 만든 사람이 붙인 임의의 이름(원래 살충제 브랜드라서 "spray=mortein"으로 재미있게 지은 것).

toleration은 Pod의 `spec` 아래, `containers`와 같은 높이에 쓴다.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: bee
spec:
  containers:
  - name: bee
    image: nginx
  tolerations:
  - key: spray
    operator: Equal
    value: mortein
    effect: NoSchedule
```

- ⚠️ toleration은 "그 노드에 **갈 수 있다**"는 허용일 뿐, "**반드시 그 노드로 간다**"는 뜻이 아니다. 특정 노드로 보내려면 nodeSelector나 nodeAffinity를 따로 써야 한다.

### Affinity: Pod를 어느 노드에 띄울지 정하는 규칙

스케줄러가 Pod를 배치할 때 이 규칙을 보고 노드를 고른다. 회사 자리 배치에서 "이 직원은 3층에 앉혀 주세요"라고 요청하는 것과 같다. 노드가 층이고, 노드의 라벨(`color=blue`)이 "3층"이라는 이름표다.

| 종류 | 기준 | 예시 |
|---|---|---|
| `nodeAffinity` | **노드의 라벨** | "SSD가 달린 노드(`disk=ssd`)에 띄워라" |
| `podAffinity` | **다른 Pod의 위치** | "redis Pod가 있는 노드에 같이 띄워라" (통신 빠르게) |
| `podAntiAffinity` | **다른 Pod의 위치** (반대) | "같은 앱 Pod끼리는 다른 노드에 흩어라" (장애 대비) |

CKAD에서는 **nodeAffinity**가 주로 나온다.

#### 긴 이름 풀이

```
requiredDuringScheduling     IgnoredDuringExecution
└ 배치할 때: 반드시 지켜라     └ 실행 중: 무시한다
```

| 이름 | 배치할 때 | 조건에 맞는 노드가 없으면 |
|---|---|---|
| `required...` | **반드시** 조건에 맞는 노드에만 | Pod가 **Pending**으로 계속 대기 |
| `preferred...` | **가능하면** 조건에 맞는 노드에 | 아무 노드에나 뜸 |

`IgnoredDuringExecution`은 이미 실행 중인 Pod는 건드리지 않는다는 뜻이다. 나중에 노드에서 `color=blue` 라벨을 떼도 그 위의 Pod는 쫓겨나지 않는다.

#### affinity를 쓰는 위치

Deployment라면 `spec.template.spec` 안에, **`containers`와 같은 들여쓰기**로 넣는다.

```yaml
spec:
  replicas: 3
  selector: ...
  template:
    metadata: ...
    spec:
      affinity:                      # ← containers와 같은 줄 높이
        nodeAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
            nodeSelectorTerms:
            - matchExpressions:
              - key: color
                operator: In
                values:
                - blue
      containers:
      - name: nginx
        image: nginx
```

#### operator

| operator | 의미 | `values` |
|---|---|---|
| `In` | 값이 목록 중 하나 | 필요 |
| `NotIn` | 값이 목록에 없음 | 필요 |
| `Exists` | **키가 있기만 하면 됨** | **쓰면 안 됨** |
| `DoesNotExist` | 키가 없어야 함 | 쓰면 안 됨 |
| `Gt` / `Lt` | 값이 숫자로 더 큼 / 작음 | 필요 (숫자 1개) |

## 🧪 랩 오답

### [Taint] taint를 견디는 Pod `bee` 만들기 — `mortein`이 뭔지 헷갈림

- **상황**: 노드에 `spray=mortein:NoSchedule` taint가 걸려 있고, 그 taint를 견디는 Pod `bee`(nginx)를 만드는 문제.
- **헷갈린 점**: `mortein`이 무슨 특별한 값인 줄 알았다.
- **정답**: 그냥 taint의 value. 체크 항목 5개(이미지 nginx, key spray, value mortein, effect NoSchedule, Running)에 그대로 대응한다.

```bash
k run bee --image=nginx --dry-run=client -o yaml > bee.yaml   # 1. yaml 뼈대 생성
# bee.yaml의 spec: 아래에 tolerations 추가 (위 개념 참고)
k apply -f bee.yaml                                            # 2. 적용
k get pod bee                                                  #    확인
```

### [Node Affinity] `blue` Deployment를 node01에만 — 체크 3개 실패

- **상황**: 채점에서 Name 항목만 통과하고 나머지 세 개(NodeAffinity, key, value)가 실패.
- **원인**: blue Deployment에 **affinity 설정이 아직 없다.** affinity가 없거나 엉뚱한 위치에 들어가 있는 경우.
- **풀이**:

```bash
# 1. node01에 라벨 붙이기
k label node node01 color=blue
k get node node01 --show-labels | grep color     # 확인

# 2. Deployment에 affinity 추가 (spec.template.spec 안, containers와 같은 들여쓰기)
k edit deploy blue

# 3. 확인
k get deploy blue -o yaml | grep -A10 affinity   # 설정이 들어갔는지
k get po -o wide                                 # NODE 열이 전부 node01인지
```

### [Node Affinity] `red` Deployment를 controlplane에만 — operator는 뭘 써야 하나?

- **상황**: nginx 이미지, replicas 2인 `red` Deployment를 controlplane 노드에만 띄우는 문제. 라벨 키 `node-role.kubernetes.io/control-plane`은 이미 controlplane에 붙어 있다.
- **헷갈린 점**: operator에 무슨 값을 넣어야 하나?
- **정답**: **`Exists`**. 이 라벨은 **값이 비어 있는 라벨**이다.

```bash
k get node controlplane --show-labels
# ...,node-role.kubernetes.io/control-plane=,...
#                                          ↑ = 뒤가 비어 있음
```

- `In`은 "값이 이것 중 하나"를 검사하는데, 비교할 값이 없다. 그래서 "이 키가 있기만 하면 된다"는 `Exists`를 쓴다.

```yaml
- matchExpressions:
  - key: node-role.kubernetes.io/control-plane
    operator: Exists            # values는 쓰지 않는다
```

- 💡 뼈대는 `k create deploy red --image=nginx --replicas=2 --dry-run=client -o yaml > red.yaml`로 빠르게.
- 💡 대상 노드에 `NoSchedule` taint가 있으면 affinity만으로는 Pending이 된다. `k describe node controlplane | grep -i taints`로 확인하고, 필요하면 toleration도 추가.
