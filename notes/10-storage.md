# 10. 스토리지: PV · PVC · StorageClass

> **한 줄 요약**: PV는 실제 저장 공간(클러스터 범위), PVC는 사용 신청서(네임스페이스 범위). 바인딩은 **이름이 아니라 조건**(accessModes·용량·storageClassName)으로 맺어진다. Pod가 쓰는 PVC는 지워도 `Terminating`에서 멈춘다.

## 개념

### PV vs PVC

| | PersistentVolume (PV) | PersistentVolumeClaim (PVC) |
|---|---|---|
| 한 줄 | **실제 저장 공간** | **저장 공간 사용 신청서** |
| 누가 만드나 | 관리자 (또는 StorageClass가 자동으로) | 개발자 |
| 적는 내용 | "NFS 서버의 이 폴더, 5Gi" (어디에, 얼마나 있나) | "3Gi, RWX 필요해요" (얼마나 필요한가) |
| 범위 | **클러스터 전체** (네임스페이스 없음) | **네임스페이스** 안 |
| Pod가 직접 쓰나 | ❌ | ✅ Pod는 PVC 이름만 지정 |

주차장 비유로 보면:

```
PV     = 주차 자리 (관리자가 미리 그어 둔 칸: "B1-23번, 대형차 가능")
PVC    = 주차권 신청 ("중형차 한 대 자리 주세요")
바인딩 = 조건에 맞는 자리를 배정 (1:1, 한 자리에 한 차)
Pod    = 차 (주차권만 보여 주면 됨, 몇 번 칸인지 몰라도 됨)
```

💡 Pod에서는 이렇게 PVC 이름만 적는다:

```yaml
spec:
  containers:
  - name: app
    image: nginx
    volumeMounts:
    - name: data
      mountPath: /log
  volumes:
  - name: data
    persistentVolumeClaim:
      claimName: claim-log-1
```

💡 accessModes 약자: `ReadWriteOnce`(RWO, 한 노드에서 읽기·쓰기) / `ReadOnlyMany`(ROX) / `ReadWriteMany`(RWX, 여러 노드에서 동시에 읽기·쓰기) / `ReadWriteOncePod`(RWOP, Pod 하나만)

### PV의 `nfs:`

**NFS(Network File System)는 네트워크로 공유하는 폴더다.** 파일 서버 한 대가 폴더를 공유하면, 다른 서버들이 그 폴더를 **자기 디스크처럼** 마운트해서 쓴다. 윈도우의 "네트워크 드라이브"와 비슷하다.

PV의 `nfs:` 항목은 **"이 볼륨의 실제 저장 위치는 NFS 서버의 이 폴더다"**라는 뜻이다.

```yaml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: pv-nfs
spec:
  capacity:
    storage: 5Gi
  accessModes:
  - ReadWriteMany            # 여러 노드에서 동시에 읽고 쓰기 가능
  nfs:
    server: 10.0.0.50        # NFS 서버 주소
    path: /exports/data      # 서버에서 공유하는 폴더
```

### `persistentVolumeReclaimPolicy`

**PVC를 지웠을 때 PV(와 데이터)를 어떻게 처리할지** 정하는 설정이다. 주차권을 반납한 뒤 그 자리를 어떻게 할지 정하는 것과 같다.

| 값 | PVC 삭제 후 PV | 데이터 | 기본값인 경우 |
|---|---|---|---|
| `Retain` | **Released** 상태로 남음 | **보존** | 손으로 만든 PV |
| `Delete` | PV도 삭제 | 실제 디스크까지 **삭제** | StorageClass로 자동 생성된 PV |
| `Recycle` | 데이터만 지우고 재사용 | 삭제 (`rm -rf`) | ⚠️ 지원 중단 (쓰지 마세요) |

Retain의 동작:

```
PVC 삭제
  ▼
PV 상태: Bound → Released       ← 데이터는 그대로 남아 있음
  ▼
새 PVC를 만들어도 이 PV에 바인딩 안 됨 ❌
  (이전 PVC의 흔적 claimRef가 남아 있어서)
  ▼
관리자가 직접 정리해야 함:
  - 데이터 백업 후 PV 삭제, 또는
  - claimRef를 지워서 다시 Available로 만들기
```

```bash
k get pv
# NAME     CAPACITY   RECLAIM POLICY   STATUS     CLAIM
# pv-log   100Mi      Retain           Released   default/claim-log

k patch pv pv-log -p '{"spec":{"claimRef":null}}'     # 다시 Available로
```

**왜 Retain을 쓰나?** 실수로 PVC를 지워도 **DB 데이터 같은 중요한 데이터가 날아가지 않게** 하기 위해서다.

### PVC ↔ PV 바인딩 규칙

accessMode는 **짝을 정하는 기준이 아니라 "후보를 걸러 내는 조건"**이다. 조건을 통과한 PV가 여러 개면, Kubernetes가 그중 하나를 골라 준다.

```
1. 거르기 (조건에 안 맞는 PV 제외)
   - accessModes 포함하나?
   - 용량 ≥ 요청량?
   - storageClassName 같나?
   - selector 라벨 맞나? (있다면)
   - 이미 다른 PVC에 Bound 안 됐나?

2. 고르기 (남은 후보 중)
   - 요청을 만족하는 것 중 용량이 가장 작은 PV를 선택 (낭비 최소화)

3. 1:1로 묶기
   - 선택된 PV는 이 PVC 전용이 됨 (다른 PVC는 못 씀)
```

예시: PVC가 `RWX, 50Mi`를 요청했을 때

| PV | 모드 | 용량 | 결과 |
|---|---|---|---|
| pv-a | RWO | 100Mi | ❌ 모드 불일치로 탈락 |
| pv-b | RWX | 30Mi | ❌ 용량 부족으로 탈락 |
| pv-c | RWX | 1Gi | 후보 |
| **pv-d** | **RWX** | **100Mi** | ✅ **선택** (후보 중 가장 작음) |

용량까지 똑같은 후보가 여러 개면 **어느 것이 선택될지 보장되지 않는다.**

#### 특정 PV와 확실히 묶고 싶을 때

**1. PVC에 `volumeName`으로 지정 (가장 확실)**

```yaml
kind: PersistentVolumeClaim
metadata:
  name: claim-log-1
spec:
  volumeName: pv-log            # ← 이 PV로만 바인딩
  accessModes: [ReadWriteMany]
  resources:
    requests: {storage: 50Mi}
  storageClassName: ""
```

이 경우에도 accessMode와 용량 조건은 맞아야 한다. 안 맞으면 계속 Pending.

**2. PV에 라벨, PVC에 selector**

```yaml
# PV
metadata:
  labels:
    app: log
---
# PVC
spec:
  selector:
    matchLabels:
      app: log                  # 이 라벨이 붙은 PV 중에서만 고름
```

**3. PV 쪽에서 예약 (`claimRef`)**

```yaml
# PV
spec:
  claimRef:
    namespace: default
    name: claim-log-1           # 이 PVC만 이 PV를 가져갈 수 있음
```

### StorageClass

**PV를 자동으로 만들어 주는 "주문 양식"**이다. 동적 프로비저닝을 담당하는 게 StorageClass다.

```
[수동 / 정적]  관리자가 PV를 미리 만들어 둠 → PVC가 맞는 PV를 찾아 바인딩
[자동 / 동적]  PVC가 storageClassName을 적음 → StorageClass가 그 자리에서 PV(와 실제 디스크)를 만듦
```

주차장 비유로 이어 가면, 정적 방식은 미리 그어 둔 칸 중에서 고르는 것이고, StorageClass는 **"신청하면 그 크기에 맞게 칸을 새로 그어 주는 담당자"**다.

```yaml
# PVC가 StorageClass 이름만 적으면
kind: PersistentVolumeClaim
spec:
  storageClassName: local-path
  accessModes: [ReadWriteOnce]
  resources:
    requests: {storage: 1Gi}
# → local-path StorageClass가 1Gi짜리 PV를 자동 생성해서 바인딩
```

`k describe storageclass` 항목 해석:

| 항목 | 의미 |
|---|---|
| `Provisioner` | **누가 실제로 디스크를 만드나** (프로그램/플러그인 이름) |
| `Parameters` | 만들 때 넘길 옵션 (디스크 종류, 복제 수 등) |
| `ReclaimPolicy` | 자동 생성된 PV의 reclaim 정책 (기본 **Delete**) |
| `VolumeBindingMode` | 언제 PV를 만드나 (아래) |
| `IsDefaultClass` | PVC에 storageClassName을 안 적으면 이 클래스를 씀 |
| `AllowVolumeExpansion` | 나중에 PVC 용량을 늘릴 수 있나 |

💡 `VolumeBindingMode`:

| 값 | 동작 |
|---|---|
| `Immediate` | PVC를 만들자마자 PV를 만들고 바인딩 |
| `WaitForFirstConsumer` | 그 PVC를 쓰는 **Pod가 스케줄될 때까지 바인딩을 미룬다** → Pod 없이 PVC만 있으면 Pending이 정상 |

## 🧪 랩 오답

### [PV/PVC] PVC가 사용 가능한 PV에 바인딩되지 않는 이유는? — "이름 불일치"를 골라서 ❌

- **보기**: Access Modes Mismatch / PV and PVC name mismatch / Reclaim Policy not set correctly / Capacity Mismatch
- **내 답**: PV and PVC name mismatch ❌
- **정답**: **Access Modes Mismatch** ✅
- **근거**: PV의 Access Modes는 **RWX**(ReadWriteMany)인데, 이 랩의 PVC `claim-log-1`은 **ReadWriteOnce**로 만들어져 있다. 요청한 모드를 PV가 제공하지 않으니 바인딩이 안 된다.
- **헷갈린 포인트**: PVC의 describe에서 `Access Modes:`가 **비어 있는 게** 헷갈렸다. 그 칸은 **바인딩된 뒤 실제로 받은 모드**를 보여 줘서, Pending 상태에서는 비어 있다. PVC가 **요청한** 모드는 spec에서 봐야 한다.

  ```bash
  k get pvc claim-log-1 -o yaml | grep -A1 accessModes
  #   accessModes:
  #   - ReadWriteOnce      ← 요청한 모드 (PV는 RWX만 제공)
  ```

- **나머지 보기가 오답인 이유**:

  | 보기 | 판단 | 이유 |
  |---|---|---|
  | Access Modes Mismatch | ✅ | PVC는 RWO, PV는 RWX |
  | PV and PVC name mismatch | ❌ | **이름은 바인딩과 관계없다.** 조건(모드, 용량, StorageClass)만 맞으면 이름이 달라도 붙는다 |
  | Reclaim Policy not set correctly | ❌ | Reclaim Policy는 **PVC를 지운 뒤**의 처리 방식일 뿐, 바인딩 조건이 아니다 |

- 💡 **다음엔**: PVC의 accessModes는 만든 뒤 수정할 수 없다. 지우고 RWX로 다시 만든다 (`k get pvc claim-log-1 -o yaml > pvc.yaml` → 수정 → `k replace --force -f pvc.yaml`).
- 💡 이름과 상관없이 바인딩된다는 게 핵심이고, 반대로 특정 PV에 꼭 묶고 싶으면 위 [특정 PV와 확실히 묶고 싶을 때](#특정-pv와-확실히-묶고-싶을-때) 방법을 쓴다.

### [PV/PVC] PVC를 지워 보고 무슨 일이 일어나는지 보라 — 정답은 맞혔지만 문제와 답이 이해가 안 됨

- **문제가 묻는 것**: "PVC를 지워 보고 무슨 일이 일어나는지 보세요. 명령이 멈추면 Ctrl+C로 빠져나오세요." `k delete pvc claim-log-1`을 실행했을 때 **PVC가 실제로 지워지는지, 아니면 다른 일이 생기는지** 관찰하라는 문제.
- **정답**: PVC가 **Terminating에서 멈춘다.** webapp Pod가 아직 쓰고 있기 때문. 화면(describe)에 증거가 다 있다.

  | describe 항목 | 값 | 의미 |
  |---|---|---|
  | `Status` | Terminating (lasts 84s) | 삭제 요청은 받았지만 84초째 못 지우는 중 |
  | `Used By` | webapp | 이 PVC를 webapp Pod가 사용 중 |
  | `Finalizers` | `kubernetes.io/pvc-protection` | "사용 중이면 지우지 마" 보호 장치 |
  | `Conditions` | Unused False, "A pod is currently referencing this PVC" | 사용 중이라 지울 수 없음 |

- 💡 **이후**: 그 PVC를 쓰는 Pod(webapp)를 지우면 그제서야 PVC 삭제가 끝난다. 그다음 PV는 reclaim policy(Retain)에 따라 `Released`가 된다.
