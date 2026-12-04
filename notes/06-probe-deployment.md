# 06. Probe · Deployment

> **한 줄 요약**: readiness 실패 → Service에서 빠짐(재시작 X). liveness 실패 → 컨테이너 재시작. 멈춘 컨테이너를 살리는 건 liveness뿐이다.

## 개념

### readinessProbe vs livenessProbe

- **readiness**: "지금 손님 받을 준비 됐어?" → 실패하면 **트래픽을 끊는다**
- **liveness**: "너 살아 있어?" → 실패하면 **컨테이너를 재시작한다**

| | readinessProbe | livenessProbe |
|---|---|---|
| 질문 | 요청을 받을 수 있나? | 프로세스가 멈추지(데드락) 않았나? |
| 실패하면 | Service 엔드포인트에서 **빠짐** (트래픽 안 옴) | 컨테이너 **재시작** (RESTARTS 증가) |
| 컨테이너는 | 계속 살아 있음 | 죽였다가 다시 띄움 |
| 회복되면 | 다시 트래픽 받음 | (재시작 후 처음부터) |
| `k get po`에서 | `READY 0/1` | `RESTARTS` 숫자 증가 |

💡 YAML 모양:

```yaml
containers:
- name: web
  image: webapp
  readinessProbe:
    httpGet:
      path: /ready
      port: 8080
    periodSeconds: 5
  livenessProbe:
    httpGet:
      path: /live
      port: 8080
    initialDelaySeconds: 80     # 앱이 뜰 때까지 기다렸다가 검사 시작
    periodSeconds: 10           # 검사 간격
    failureThreshold: 3         # 연속 몇 번 실패하면 실패로 판정
```

### `k get deploy`의 `READY 4/4`

```
$ k get deploy
NAME       READY   UP-TO-DATE   AVAILABLE   AGE
frontend   4/4     4            4           2m13s
```

네, **Pod 개수**다. `4/4`는 "원하는 Pod 4개 중 4개가 준비 완료"라는 뜻.

```
READY  4/4
       │ └ 원하는 Pod 수 (replicas)
       └── readinessProbe까지 통과해서 트래픽을 받을 수 있는 Pod 수
```

- 💡 `UP-TO-DATE`: 최신 Pod 템플릿으로 만들어진 Pod 수, `AVAILABLE`: 사용자에게 서비스 가능한 Pod 수.

### 배포 전략: `StrategyType: RollingUpdate`

Deployment가 **이미지 등을 바꿀 때 Pod를 어떤 방식으로 교체할지** 정하는 설정이다. `RollingUpdate`는 조금씩 차례로 교체하는 방식이고, 기본값이다.

```
$ k describe deploy frontend
StrategyType:           RollingUpdate
RollingUpdateStrategy:  25% max unavailable, 25% max surge
```

| | RollingUpdate (기본) | Recreate |
|---|---|---|
| 방식 | 새 Pod를 띄우고 옛 Pod를 내리는 걸 **조금씩 반복** | 옛 Pod를 **전부 내린 뒤** 새 Pod를 전부 띄움 |
| 다운타임 | 없음 | **있음** (전부 내려간 사이) |
| 옛 버전과 새 버전이 같이 실행되나 | 잠깐 같이 실행됨 | 절대 같이 안 실행됨 |
| 언제 쓰나 | 대부분의 웹 서비스 | DB 스키마가 바뀌어 두 버전이 공존하면 안 될 때 |

- 💡 `max unavailable`: 업데이트 중 replicas보다 **줄어들어도 되는** Pod 수, `max surge`: replicas보다 **더 띄워도 되는** Pod 수.
- 💡 ⚠️ Recreate로 바꿀 때는 `rollingUpdate:` 블록을 지워야 한다. 남아 있으면 저장이 거부된다.

```yaml
spec:
  strategy:
    type: Recreate        # rollingUpdate: 아래 내용은 통째로 삭제
```

### 💡 롤아웃할 때 쓰는 명령

```bash
k set image deploy/frontend <컨테이너 이름>=<이미지>:v2   # 이미지 교체 → 롤링 업데이트 시작
k get pods -w                                             # 교체 과정 지켜보기 (01. kubectl 참고)
k rollout status deploy/frontend
k rollout history deploy/frontend
k rollout undo deploy/frontend                            # 이전 버전으로 되돌리기
```

## 🧪 랩 오답

### [Readiness/Liveness] 앱이 freeze되면 어떻게 되나?

- **상황**: Pod 중 하나에서 앱을 freeze시킨 뒤, Pod 상태와 사용자 영향을 확인하는 문제. 이 랩의 Pod에는 readinessProbe만 있고 livenessProbe는 없다.
- **내 답**: "컨테이너가 재시작된다" ❌
- **정답**: 사용자는 영향을 받지 않는다 ✅ (힌트 내용으로 추론한 결론)
- **왜 "컨테이너 재시작"이 오답인가**:
  - 컨테이너를 자동으로 재시작시키는 건 **liveness probe**다. 앱이 멈추면 liveness가 실패하고, kubelet이 컨테이너를 재시작한다.
  - 이 랩에는 liveness probe가 **없다.** 그래서 앱이 freeze돼도 재시작되지 않고, 수동으로 재시작하기 전까지 멈춘 상태로 남는다.
- **실제로 일어나는 일**:
  1. 앱이 freeze되면 **readiness probe가 실패**하고, 그 Pod가 `NotReady`가 된다 (`k get pod`에서 `READY 0/1`).
  2. NotReady Pod는 **Service의 endpoints에서 빠진다.** Service는 Ready인 Pod에만 트래픽을 보내므로, 이후 요청은 정상 Pod로만 간다.
  3. 그래서 curl 테스트를 돌리면 요청이 정상 Pod로만 분산돼 성공하고, 사용자는 영향을 받지 않는다.
- **정리**:

  | 프로브 | 역할 |
  |---|---|
  | readiness | 트래픽을 받을 수 있는지 판단해, 비정상이면 **Service 대상에서 제외** (복구는 안 함) |
  | liveness | 살아 있는지 판단해, 비정상이면 **컨테이너를 재시작** |

  이 문제는 "readiness만 있으면 트래픽 보호는 되지만 멈춘 컨테이너는 복구되지 않는다"는 걸 보여 주려는 것. 그래서 실무에서는 두 프로브를 같이 설정한다.
- **참고**: readiness probe가 실패로 판정되기까지는 `periodSeconds × failureThreshold`만큼 시간이 걸린다. 그 사이에는 멈춘 Pod로 간 요청이 지연될 수 있다.
