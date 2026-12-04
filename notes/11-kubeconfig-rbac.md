# 11. kubeconfig · RBAC · 사용자

> **한 줄 요약**: kubeconfig는 "어디에(cluster) 누구로(user)" 접속할지의 조합(context) 모음이다. RBAC은 Role(권한 목록)을 RoleBinding으로 **이름**에 연결하는 것. Kubernetes에는 사용자 객체가 없다 — Linux 사용자와도 무관하다.

## 개념

### kubeconfig 구조

```
clusters:        어디에 접속하나  (API 서버 주소 + CA 인증서)
users:           누구로 접속하나  (인증서/키)
contexts:        cluster + user 조합에 이름을 붙인 것
current-context: 지금 쓰는 context
```

`use-context`는 **`current-context` 한 줄만 바꾸는** 명령이다. clusters, users, contexts 목록은 그대로다.

```bash
k config get-contexts                               # 목록 (* 표시가 현재 context)
k config current-context                            # 현재 context
k config use-context <이름>                          # context 바꾸기
k config set-context --current --namespace=dev      # 현재 context의 기본 네임스페이스 바꾸기
```

- ⚠️ 시험에서는 문제마다 맨 위에 그 문제를 풀 환경으로 옮기는 명령(`kubectl config use-context xxx`나 `ssh <호스트>`)이 주어진다. **문제를 풀기 전에 반드시 복사해서 실행.** 다른 클러스터에서 풀면 맞게 풀어도 0점.

### Role = 권한 목록

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: config-reader
  namespace: default
rules:
- apiGroups: [""]                  # ConfigMap은 core 그룹 → ""
  resources: ["configmaps"]        # ← 대상: ConfigMap
  verbs: ["get", "list", "watch"]
  resourceNames: ["app-config"]    # (선택) 이 ConfigMap만
```

```bash
k create role config-reader --verb=get,list,watch --resource=configmaps --resource-name=app-config
```

#### ConfigMap과 Role은 어떤 관계?

**직접적인 관계는 없다.** 하는 일이 전혀 다른 리소스다.

| | ConfigMap | Role |
|---|---|---|
| 정체 | **설정 값** 저장소 | **권한** 목록 |
| 내용 | `DB_HOST=mysql`, `application.yml` 등 | "configmaps를 get, list 할 수 있다" 등 |
| 쓰는 곳 | Pod의 env, volume | RoleBinding으로 사용자/ServiceAccount에 연결 |

둘이 만나는 지점은 하나다. **Role은 "ConfigMap을 읽을 수 있는 권한"을 줄 수 있다.** ConfigMap이 Role이 권한을 다루는 대상 중 하나인 것.

### RoleBinding = Role을 누군가에게 연결

**Role(권한 목록)을 누군가에게 연결해 주는 것**이다. Role만 만들어서는 아무 효과가 없고, RoleBinding으로 "**이 권한을 이 사람에게 준다**"고 이어 줘야 적용된다.

비유: 회사 출입증

```
Role        = 출입증 종류 ("3층 회의실 출입 가능")          ← 무엇을 할 수 있나
RoleBinding = 출입증 발급 대장 ("김개발에게 3층 출입증 발급")  ← 누구에게 줬나
User/SA     = 사람
```

출입증 종류만 정해 두고 아무에게도 발급하지 않으면 아무도 3층에 못 들어간다. Role만 있고 RoleBinding이 없는 상태가 이와 같다.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: dev-user-binding
  namespace: default
subjects:                         # 누구에게 (여러 명 가능)
- kind: User
  name: dev-user
  apiGroup: rbac.authorization.k8s.io
roleRef:                          # 어떤 Role을
  kind: Role
  name: developer
  apiGroup: rbac.authorization.k8s.io
```

```bash
k create rolebinding dev-user-binding --role=developer --user=dev-user    # 💡 명령형
```

### `apiGroups`란

**Kubernetes 리소스를 종류별로 묶어 놓은 그룹 이름**이다. Role에서는 "**어느 그룹의 리소스에 대한 권한인지**"를 적는 칸이다.

YAML 첫 줄의 `apiVersion`과 같은 정보다. 모든 YAML 첫 줄의 `apiVersion`이 `그룹/버전` 형식이고, **슬래시 앞부분이 API Group**이다.

```yaml
apiVersion: apps/v1                # 그룹: apps
kind: Deployment

apiVersion: batch/v1               # 그룹: batch
kind: Job

apiVersion: networking.k8s.io/v1   # 그룹: networking.k8s.io
kind: Ingress

apiVersion: v1                     # 슬래시 없음 → 그룹: "" (core)
kind: Pod
```

- 💡 헷갈리면 `k api-resources`의 APIVERSION 열을 본다 (예: `k api-resources | grep -i deploy`).

#### 헷갈렸던 것: `apiGroups: [""]`처럼 비워 두면 위의 `rbac.authorization.k8s.io/v1`을 쓴다는 말?

**아니다. 둘은 서로 다른 것을 가리킨다.**

```yaml
apiVersion: rbac.authorization.k8s.io/v1   # ① Role "자신"이 속한 그룹
kind: Role
metadata:
  name: developer
rules:
- apiGroups: [""]                          # ② 권한을 줄 "대상"(pods)이 속한 그룹
  resources: ["pods"]
  verbs: ["get", "watch", "list"]
```

| 위치 | 가리키는 것 | 이 YAML에서 |
|---|---|---|
| ① 맨 위 `apiVersion` | **Role이라는 리소스 자체**의 그룹/버전 | Role은 `rbac.authorization.k8s.io` 그룹 |
| ② rules의 `apiGroups` | **권한 대상 리소스**의 그룹 | pods는 core 그룹 → `""` |

`""`는 "비워 뒀으니 위에 있는 걸 따라간다"는 뜻이 아니다. **"core 그룹"을 나타내는 정식 이름이 빈 문자열**인 것이다. Pod의 YAML이 `apiVersion: v1`(그룹 없이 버전만)인 것과 같은 이유.

### Role 관련 명령

```bash
k get roles -A                                            # 모든 네임스페이스의 Role
k describe role <이름> -n <ns>                             # 권한 내용
k get rolebinding -n <ns> -o wide                         # 어떤 Role이 누구에게 연결됐나 (ROLE, USERS, GROUPS, SERVICEACCOUNTS 열)
k auth can-i get configmaps -n kube-system --as dev-user  # 특정 사용자의 권한 확인
```

### 💡 Role vs ClusterRole

- Role / RoleBinding: **한 네임스페이스 안**의 권한.
- ClusterRole / ClusterRoleBinding: **클러스터 전체**. 노드(nodes), PV, StorageClass, Namespace처럼 **네임스페이스가 없는 리소스**는 ClusterRole로만 권한을 줄 수 있다. 그래서 아래 michelle의 노드 권한이 ClusterRoleBinding이다.

```bash
k api-resources --namespaced=false     # 네임스페이스가 없는(클러스터 범위) 리소스 목록
k create clusterrole node-admin --verb=get,list,watch,create,delete --resource=nodes
k create clusterrolebinding michelle-binding --clusterrole=node-admin --user=michelle
```

### Kubernetes의 "사용자"는 Linux 사용자가 아니다

Kubernetes의 사용자는 **API 서버에 요청을 보내는 사람의 이름표**일 뿐이다. 리눅스 계정과는 완전히 별개다.

| | Kubernetes 사용자 (RBAC의 User) | 리눅스 사용자 |
|---|---|---|
| 의미 | **kubectl로 API 서버에 요청하는 사람** | 서버(OS)에 로그인하거나 프로세스를 실행하는 계정 |
| 어디에 등록되나 | **어디에도 없음** (인증서의 CN 등으로 증명) | `/etc/passwd` |
| 만드는 명령 | 없음 | `useradd` |
| 권한 관리 | Role / RoleBinding | 파일 권한, sudo |
| 예 | `michelle`, `dev-user` | `root`, `ubuntu`, UID 1010 |

사용자 목록을 조회하는 명령도 서로 다른 걸 본다:

| 조회한 것 | 무엇 |
|---|---|
| `cut -d: -f1 /etc/passwd` | **Linux 사용자** (이 서버에 로그인하는 계정) |
| `k config get-users` | **내 kubeconfig 파일**에 저장된 접속 정보 |
| RoleBinding의 `kind: User` | **Kubernetes가 권한을 판단할 때 쓰는 이름** |

헷갈리는 이유: Kubernetes 안에 "사용자"가 **두 종류** 나온다.

```yaml
# ① RBAC의 User → 리눅스와 무관 (API 접근 권한)
subjects:
- kind: User
  name: michelle

# ② securityContext의 runAsUser → 이건 리눅스 사용자(UID)가 맞음 (컨테이너 프로세스)
securityContext:
  runAsUser: 1010
```

| | 누구 | 무엇을 통제 |
|---|---|---|
| RBAC `User` | **사람** (kubectl 쓰는 개발자) | "Pod를 조회/삭제할 수 있나?" |
| `runAsUser` | **컨테이너 안의 프로세스** | "이 파일을 읽을 수 있나? 1024 미만 포트를 열 수 있나?" |

### 인증(401)과 인가(403)

Kubernetes는 **회원 명부를 갖고 있지 않다.** 대신 **요청이 들어올 때 신분증을 보고 이름을 읽는다.**

```
michelle의 kubectl ──(인증서: CN=michelle, 클러스터 CA가 서명)──▶ API 서버
                                                                    │
    1. 인증: "클러스터 CA가 서명한 인증서네. 이름은 michelle"                 ✅
    2. 인가: RoleBinding 중에 "michelle"이라는 이름이 있나? → node-admin 권한  ✅
```

"계정을 만든다"는 단계는 없다. 대신 두 가지가 각각 따로 필요하다.

| 단계 | 질문 | michelle에게 필요한 것 | 실패하면 |
|---|---|---|---|
| **인증** (Authentication) | 너 누구야? | 클러스터 CA가 서명한 인증서 (CN=michelle) | **401 Unauthorized** |
| **인가** (Authorization) | 그거 해도 돼? | RoleBinding에 `michelle` 이름이 있어야 함 | **403 Forbidden** |

"계정을 만든다"는 실제로는 **인증서를 발급해 주고 + RoleBinding에 이름을 적는 것**이다.

| jichan의 상황 | 결과 |
|---|---|
| 유효한 인증서가 없음 | 401: 아예 누군지 모름 |
| 인증서(CN=jichan)는 있지만 RoleBinding이 없음 | 403: 누군지는 알지만 아무것도 못 함 |

권한은 켜고 끄는 스위치("kubectl을 쓸 수 있나 마나")가 아니라 **리소스별·동작별로 세세하게** 정해진다.

```bash
k auth can-i list nodes --as michelle      # yes  (node-admin에 있음)
k auth can-i delete pods --as michelle     # no   (Role에 없음)
k auth can-i get secrets --as michelle     # no
```

### 인증서는 어디에 있나 (실제 환경)

```
1. michelle: 개인키를 만들고 서명 요청서(CSR, CN=michelle) 작성
2. 관리자:   클러스터 CA로 서명해서 인증서를 발급 (k certificate approve)
3. michelle: 받은 인증서와 개인키를 자기 kubeconfig에 등록
4. michelle: kubectl 실행 → 인증서가 요청에 자동으로 붙어 감
```

| 무엇 | 어디에 있나 |
|---|---|
| michelle의 **개인키** | michelle의 PC에만 (클러스터는 모름) |
| michelle의 **인증서** | michelle의 PC에 (클러스터가 따로 보관할 필요 없음) |
| **클러스터 CA 개인키** | control plane 노드 `/etc/kubernetes/pki/ca.key` |
| **RoleBinding** | 클러스터 (etcd) |

## 🧪 랩 오답

### [kubeconfig] dev-user로 test-cluster-1에 접속하도록 `/root/my-kube-config`의 current context 설정

- **상황**: 이미 있는 context 중에서 dev-user + test-cluster-1 조합을 골라 current context로 설정. 기본 파일 `~/.kube/config`는 건드리면 안 되고, `/root/my-kube-config`를 옮겨도 안 된다.
- **정답**:

  ```bash
  kubectl config use-context research --kubeconfig=/root/my-kube-config
  ```

- **왜 `research`인가**: 문제 조건은 **dev-user**로 **test-cluster-1**에 접속하는 **이미 있는** context를 고르라는 것. contexts 목록에서 둘 다 맞는 건 `research` 하나뿐이다.

  ```yaml
  - name: research           # ← 이 context
    context:
      cluster: test-cluster-1  # ✅
      user: dev-user           # ✅
  ```

- **`--kubeconfig`가 꼭 필요한 이유**: 빼면 kubectl은 **기본 파일 `~/.kube/config`**를 고친다. 그러면 두 가지 문제가 생긴다.
  - 그 파일에는 `research` context가 없어서 에러가 난다.
  - 문제에서 "기본 파일은 건드리지 마라"고 했다.
- **확인**: 파일 맨 아래의 `current-context:` 값이 `research`로 바뀌었으면 성공.

  ```bash
  kubectl config current-context --kubeconfig=/root/my-kube-config
  # research
  ```

- 💡 고를 때: `k config get-contexts --kubeconfig=/root/my-kube-config`로 목록을 띄워 CLUSTER와 AUTHINFO 열이 둘 다 맞는 줄을 찾는다.

### [RBAC] kube-system의 `kube-proxy` Role은 어떤 리소스에 접근할 수 있나?

```bash
k describe role kube-proxy -n kube-system
# Resources    Non-Resource URLs   Resource Names   Verbs
# configmaps   []                  [kube-proxy]     [get]
```

- **보기**: pods / deployments / secrets / configmaps
- **정답**: **configmaps**. 바로 위 "Role이 ConfigMap 읽기 권한을 주는" 실제 예다.
- **describe 해석**:

  | 열 | 값 | 의미 |
  |---|---|---|
  | Resources | `configmaps` | 대상 리소스 종류: ConfigMap |
  | Non-Resource URLs | `[]` | `/healthz` 같은 API 경로 권한 (없음) |
  | Resource Names | `[kube-proxy]` | ConfigMap 중에서도 **`kube-proxy`라는 이름 하나만** |
  | Verbs | `[get]` | **조회만** 가능 (list, update, delete 불가) |

  한 문장으로: **"kube-system 네임스페이스의 `kube-proxy` ConfigMap 하나를 `get`(조회)만 할 수 있다."**
- **나머지 보기가 오답인 이유**: pods, deployments, secrets는 `Resources` 열에 없다. **Role에 적힌 것만 허용되고, 안 적힌 건 전부 거부**된다. NetworkPolicy처럼 RBAC도 화이트리스트 방식.
- **이 Role은 왜 있나**: kube-proxy의 설정(iptables 모드 등)이 `kube-proxy` ConfigMap에 들어 있다. kubeadm으로 만든 클러스터에서는 **새 노드가 클러스터에 합류(join)할 때** 이 설정을 읽어야 해서 이 권한을 준다. 누구에게 줬는지는 RoleBinding에서 확인한다.

  ```bash
  k describe rolebinding kube-proxy -n kube-system
  # Role:      kube-proxy
  # Subjects:  Group  system:bootstrappers:kubeadm:default-node-token
  ```

  **최소 권한 원칙**의 좋은 예다. ConfigMap 전체가 아니라 **필요한 이름 하나만**, 그것도 **읽기만** 허용했다.

### [RBAC] 사용자 조회했는데 michelle이 없다 — User michelle은 어떻게 설정된 거지?

- **상황**: ClusterRoleBinding `michelle-binding`(subjects: User `michelle`, roleRef: ClusterRole `node-admin`)을 만들고 `kubectl auth can-i list nodes --as michelle`로 확인하는 랩. 그런데 `cut -d: -f1 /etc/passwd`에도, `k config get-users`(결과: `default`뿐)에도 michelle이 없다.
- **답**: 헷갈리는 게 당연하다. **Kubernetes에는 "사용자를 만드는 기능"이 아예 없다.** michelle은 어디에도 등록돼 있지 않고, RoleBinding에 **이름(문자열)으로만** 적혀 있다.

  | 조회한 것 | 무엇 | michelle과의 관계 |
  |---|---|---|
  | `/etc/passwd` | Linux 사용자 (이 서버에 로그인하는 계정) | 무관 |
  | `k config get-users` | 내 kubeconfig 파일에 저장된 접속 정보 (지금 나는 `default`로 접속 중) | 무관 |
  | RoleBinding의 `kind: User` | Kubernetes가 권한을 판단할 때 쓰는 이름 | ← michelle은 **여기에만** 있음 |

  비유: 클럽 입구 명단(RoleBinding)에 "michelle"이라고 적혀 있을 뿐, 회원 가입 같은 건 없다.

#### 그러면 `kubectl auth can-i list nodes --as michelle`은 리눅스에 사용자가 없어도 그냥 이름 기준으로 확인만 하는 거야?

- **맞다.** Linux 사용자와 전혀 관계없이, **`michelle`이라는 이름(문자열)으로 RBAC 규칙만 확인**한다.

  ```
  kubectl auth can-i list nodes --as michelle
     │
     ▼
  API 서버: "michelle이라는 이름이 nodes를 list 할 수 있나?"
     │  모든 RoleBinding / ClusterRoleBinding에서 subjects에 "michelle"이 있는지 찾음
     │  → michelle-binding 발견 → ClusterRole node-admin → nodes: list 있음
     ▼
  yes
  ```

  이 과정 어디에서도 `/etc/passwd`를 보지 않는다. 명령을 실행하는 **서버가 어디든 결과가 같다.** 내 Mac에서 쳐도 똑같이 동작한다.
- ⚠️ **이름이 틀려도 에러가 나지 않는다.**

  ```bash
  k auth can-i list nodes --as michelle      # yes
  k auth can-i list nodes --as michele       # no   ← 오타인데 에러 없이 그냥 no
  k auth can-i delete nodes --as michelle    # no   ← 권한에 없는 동작
  ```

  Kubernetes는 사용자 명부가 없어서 **"그런 사용자는 없습니다"라고 말할 수 없다.** 그냥 "그 이름에 해당하는 권한이 없다"는 의미로 `no`를 돌려준다.

#### michelle은 클러스터에서 발급받은 인증서를 갖고 있는 거야?

- **이 랩에서는 아마 갖고 있지 않다.** 랩은 ClusterRoleBinding에 `michelle`이라는 이름만 적고, `--as michelle`로 권한을 시험해 봤을 뿐이다. michelle의 인증서를 발급하는 단계는 없었다.

  ```
  ✅ ClusterRole node-admin               (권한 목록)
  ✅ ClusterRoleBinding michelle-binding  (이름 "michelle"에 연결)
  ❌ michelle의 인증서                      (발급 안 함)
  ❌ michelle의 kubeconfig                 (없음)
  ```

- michelle이라는 사람이 실제로 접속을 시도하면 **401 Unauthorized**로 거부된다. 신분증이 없으니까. **"명단에 이름은 있는데, 신분증을 가진 사람은 아직 없는" 상태**다. 그래서 `--as`로 시뮬레이션만 할 수 있다.
- 확인해 보고 싶으면: `k get csr` (michelle의 인증서 서명 요청이 있었나)
- 실제 환경에서의 발급 흐름은 위 [인증서는 어디에 있나](#인증서는-어디에-있나-실제-환경) 참고.

#### 📝 내 이해를 다듬은 버전

- **몰랐던 것**: Kubernetes가 리눅스 위에서 돌아가니까, Kubernetes 계정도 리눅스 계정이어야 한다고 생각했다. 그래서 `cut -d: -f1 /etc/passwd`에 michelle이 나올 줄 알았는데 안 나왔다.
- **알게 된 것**:
  - Kubernetes 사용자는 리눅스 계정과 **무관**하다. `/etc/passwd`에도, 클러스터 안에도 **사용자 목록이 없다.**
  - Kubernetes 사용자는 **kube-apiserver에 요청하는 사람의 이름표**다. 요청이 오면 API 서버는 두 가지를 확인한다.
    1. **인증**: 클러스터 CA가 서명한 인증서인가? 이름(CN)이 뭔가? → 실패하면 401
    2. **인가**: RoleBinding/ClusterRoleBinding에 그 이름이 있고, 그 Role이 이 동작을 허용하나? → 실패하면 403
  - 그래서 RoleBinding에 `michelle`이라고 **이름만 적으면** 된다. 그 이름을 담은 인증서로 요청하는 사람이 michelle이다.
  - 권한은 "kubectl 사용 가능/불가"가 아니라 **"어떤 리소스에 어떤 동작(get, list, delete…)을 할 수 있나"** 단위로 정해진다.
  - `kubectl auth can-i ... --as michelle`은 관리자가 michelle인 척하고 권한을 미리 확인하는 명령이다. 이름이 틀려도 에러 없이 `no`가 나온다.
  - 컨테이너의 `securityContext.runAsUser`는 반대로 **리눅스 UID가 맞다.** RBAC User와 헷갈리지 말 것.
