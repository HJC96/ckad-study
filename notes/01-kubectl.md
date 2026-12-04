# 01. kubectl 기본기

> **한 줄 요약**: 네임스페이스(`-n`)부터 챙긴다. Pod는 그 자리에서 고치기 어렵다 → 파일로 받아서 고치고 `replace --force`.

## 개념

### `kubectl exec`: 컨테이너 안으로 들어가기

```bash
k exec -it <pod> -- sh              # 기본
k exec -it <pod> -- bash            # bash가 있는 이미지라면
k exec -it <pod> -n dev -- sh       # 다른 네임스페이스의 Pod
k exec -it <pod> -c sidecar -- sh   # 컨테이너가 여러 개면 -c로 지정
k exec -it deploy/web -- sh         # Deployment의 Pod 중 하나에 들어가기
```

- `--` 뒤부터가 컨테이너 안에서 실행할 명령이다.
- 💡 `-it` 없이 쓰면 명령을 한 번만 실행하고 끝난다: `k exec <pod> -- cat /etc/os-release`
- ⚠️ `$변수`, `>`, `&&` 같은 셸 문법을 쓸 때 함정이 있다 → [03. command · args · 셸](03-command-shell.md)의 "`k exec` + `$변수`"

### `kubectl logs`

`kubectl -n elastic-stack logs kibana` = **elastic-stack 네임스페이스의 kibana Pod 로그**(컨테이너가 stdout/stderr에 출력한 내용)를 보여 준다.

```
kubectl  -n elastic-stack   logs   kibana
         └ 네임스페이스      └ 로그  └ Pod 이름
```

- `-n`은 어디에 둬도 된다. `kubectl logs kibana -n elastic-stack`과 같다.
- ⚠️ `-n`을 빼면 default 네임스페이스에서 찾아서 `Error from server (NotFound): pods "kibana" not found`. 시험에서 정말 자주 하는 실수.

| 옵션 | 의미 |
|---|---|
| `-f` | 실시간으로 계속 보기 (`tail -f`처럼, Ctrl+C로 종료) |
| `--tail=20` | 마지막 20줄만 |
| `-c sidecar` | Pod 안에 컨테이너가 여러 개면 하나 지정 |
| `--previous` | 재시작되기 전(죽은) 컨테이너의 로그 |
| `deploy/kibana` | Pod 이름 대신 Deployment로 지정 (그 Pod 중 하나의 로그) |

### 여러 리소스를 한 번에 보기

쉼표로 이어 붙인다. **쉼표 앞뒤에 띄어쓰기를 하면 안 된다.**

```bash
k get deploy,svc,po
k get deploy,rs,svc,po -o wide        # 노드와 IP까지
k get deploy,svc,po -n elastic-stack  # 특정 네임스페이스
k get deploy,svc,po -A                # 모든 네임스페이스
k get deploy,svc,po -l app=web        # 특정 라벨만
k get all
k get all -A
```

출력은 리소스 종류별로 나뉘고, 이름 앞에 종류가 붙는다.

```
NAME                       READY   UP-TO-DATE   AVAILABLE   AGE
deployment.apps/frontend   4/4     4            4           5m

NAME               TYPE        CLUSTER-IP    PORT(S)   AGE
service/frontend   ClusterIP   10.96.12.34   80/TCP    5m

NAME                           READY   STATUS    RESTARTS   AGE
pod/frontend-7b45cc55bc-pb4fj  1/1     Running   0          5m
```

- 💡 `get all`은 이름과 달리 전부가 아니다. ConfigMap, Secret, PVC, Ingress, ServiceAccount, NetworkPolicy 등은 안 나온다.

### `-w` (`--watch`)

목록을 한 번 보여 주고 끝나지 않고, **Pod 상태가 바뀔 때마다 아래에 한 줄씩 계속 출력**한다. 멈추려면 Ctrl+C.

Deployment를 롤아웃하면서 보면 이렇게 나온다:

```
$ k get pods -w
NAME                    READY   STATUS              RESTARTS   AGE
web-7b45cc55bc-pb4fj    1/1     Running             0          5m
web-6d8f9c7b44-x2k9q    0/1     Pending             0          0s    ← 새 Pod 생성
web-6d8f9c7b44-x2k9q    0/1     ContainerCreating   0          0s
web-6d8f9c7b44-x2k9q    0/1     Running             0          2s    ← readiness 대기
web-6d8f9c7b44-x2k9q    1/1     Running             0          8s    ← 준비 완료
web-7b45cc55bc-pb4fj    1/1     Terminating         0          5m    ← 옛 Pod 종료
```

화면이 새로 그려지는 게 아니라 변화가 생길 때마다 줄이 추가되는 방식이라, 같은 Pod가 여러 번 나오는 게 정상이다.

### Pod의 네임스페이스 보는 법

- 메모에 "`k get po -o wide`로 본다"라고 적어 뒀었는데, 💡 `-o wide`가 더 보여 주는 건 **IP와 NODE 열**이다.
- 네임스페이스는 `-A`를 붙여야 맨 앞에 `NAMESPACE` 열이 생긴다.

```bash
k get po -A | grep <pod 이름>
```

### `get -o yaml > 파일`과 `replace --force`는 다른 명령

같은 작업의 1단계와 3단계다.

| 명령 | 하는 일 | 클러스터 변화 |
|---|---|---|
| `k get po ubuntu-sleeper -o yaml > ubuntu-sleeper.yaml` | 지금 돌고 있는 Pod의 설정을 **파일로 저장** | 없음 (읽기만 함) |
| `k replace --force -f ubuntu-sleeper.yaml` | Pod를 **지우고 파일 내용으로 다시 생성** | Pod가 새로 만들어짐 |

```bash
k get po ubuntu-sleeper -o yaml > ubuntu-sleeper.yaml   # 1. 파일로 받기
vi ubuntu-sleeper.yaml                                  # 2. 고치기
k replace --force -f ubuntu-sleeper.yaml                # 3. 지우고 다시 만들기
```

- 💡 왜 이렇게 하나: 실행 중인 Pod는 바꿀 수 있는 필드가 거의 없다(이미지 등 몇 개만 가능). `k edit po`로 securityContext나 command를 고치면 저장이 거부되고, 수정본이 `/tmp/kubectl-edit-xxxx.yaml`에 남는다. 그 파일로 `k replace --force -f /tmp/kubectl-edit-xxxx.yaml` 하면 된다.

### `kubectl expose`: 이미 떠 있는 Pod에 Service 붙이기

```bash
k expose pod nginx --port=80 --target-port=80 --name=nginx-service
```

- expose가 그 Pod의 **라벨을 읽어서 Service의 `selector`로 자동으로 넣어 준다**. 한 줄이면 끝.
- `--port`: Service가 받는 포트, `--target-port`: 컨테이너가 듣고 있는 포트.
- 💡 Pod에 라벨이 없으면 expose할 수 없다. `k run`으로 만든 Pod에는 `run=<이름>` 라벨이 자동으로 붙어 있다.
- 💡 Pod와 Service를 한 번에: `k run nginx --image=nginx --port=80 --expose`

## 🧪 랩 오답

아직 없음. 새 오답은 [템플릿](../README.md#오답-추가하는-법)대로 여기에 추가.
