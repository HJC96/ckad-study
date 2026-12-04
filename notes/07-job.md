# 07. Job

> **한 줄 요약**: `backoffLimit` = 실패하면 몇 번까지 재시도(기본 6). `completions` = 총 몇 번 성공해야 끝나나(기본 1). `parallelism` = 동시에 몇 개 돌리나.

## 개념

### `backoffLimit`

Job이 **실패했을 때 몇 번까지 다시 시도할지** 정하는 설정이다. 기본값은 **6**. 이 횟수를 넘기면 Job은 **Failed**로 끝난다.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: report
spec:
  backoffLimit: 3                 # 3번까지 재시도
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: report
        image: busybox
        command: ["sh", "-c", "exit 1"]    # 일부러 실패
```

```
1번째 실패 → 10초 후 재시도
2번째 실패 → 20초 후 재시도
3번째 실패 → 40초 후 재시도
4번째 실패 → 한도 초과 → Job Failed (BackoffLimitExceeded)
```

- 이름이 **back-off**인 이유는 재시도 간격이 **10초 → 20초 → 40초…**처럼 점점 늘어나기 때문이다. 최대 6분까지 늘어난다.
- 💡 Job의 `restartPolicy`는 `Never` 또는 `OnFailure`만 된다 (`Always` 불가).

### `completions`와 `parallelism`

`completions: 10`은 "**Pod가 성공적으로 끝나는 것을 총 10번 채워야 Job이 완료된다**"는 뜻이다. 기본값은 1.

| 필드 | 의미 | 기본값 |
|---|---|---|
| `completions` | 총 **몇 번 성공**해야 끝나나 | 1 |
| `parallelism` | 동시에 **몇 개 Pod**를 돌리나 | 1 |

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: batch-processor
  namespace: batch
spec:
  parallelism: 10
  completions: 10       # Pod 10개를 한꺼번에 띄우고, 10개가 다 성공하면 끝
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: processor
        image: processor-image:v1
```

- 💡 `completions: 3`, `parallelism: 1`이면 하나씩 차례로 돌려서 3번 성공하면 끝.
- 💡 뼈대는 명령형으로 만들고 필드만 추가: `k create job <이름> --image=<이미지> --dry-run=client -o yaml > job.yaml`

## 🧪 랩 오답

### [Job] `k logs jobs/throw-dice-job`에서 나온 값 `2`는 뭔가?

```
$ k logs jobs/throw-dice-job
Found 4 pods, using pod/throw-dice-job-zrl2c
2
```

- **답**: `2`는 **주사위를 던진 결과**다. throw-dice-job의 Pod 하나가 출력한 로그.

  ```
  Found 4 pods, using pod/throw-dice-job-zrl2c   ← 이 Job이 만든 Pod가 4개인데, 그중 zrl2c의 로그만 보여 줌
  2                                              ← zrl2c가 던진 주사위 값
  ```

- **이 랩의 상황**: KodeKloud의 throw-dice 이미지는 **1~6 중 랜덤한 숫자를 출력**한다.
  - 6이 나오면 성공(exit 0)
  - 그 외의 숫자면 실패(exit 1)
- 그래서 6이 나올 때까지 Job이 Pod를 계속 새로 만든다(`backoffLimit`만큼). **Pod가 4개**라는 건 지금까지 4번 던졌다는 뜻이고, zrl2c는 그중 2가 나와서 실패한 Pod다.
- 💡 Pod별로 보려면: `k get po -l job-name=throw-dice-job` → `k logs <pod 이름>`
