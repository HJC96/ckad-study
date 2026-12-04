# 03. command · args · 셸

> **한 줄 요약**: YAML의 `command`에는 셸이 없다. 셸 문법(`&&`, `|`, `>`, `$`)을 쓸 때만 `sh -c`로 셸을 불러온다. 기준은 "Pod 안이냐 밖이냐"가 아니라 "셸 문법을 쓰느냐"다.

## 개념

### `sh -c`가 뭔가

`sh`는 셸 프로그램이고, `-c`는 **"뒤에 오는 문자열을 명령으로 실행하라"**는 옵션이다.

```
sh   -c   'sleep 1200'
└셸  └명령 문자열을 실행  └실행할 내용 (문자열 하나)
```

터미널에서 `sleep 1200`을 직접 치는 것과 같은 효과다.

### 왜 굳이 sh를 거치나

Kubernetes의 `command`는 **셸 없이 프로그램을 바로 실행**한다. 그래서 셸이 해 주던 기능을 쓸 수 없다.

```yaml
# ❌ 안 됨: "echo"라는 프로그램에 인자 "hello", "&&", "sleep", "3600"을 넘길 뿐
command: ["echo", "hello", "&&", "sleep", "3600"]

# ✅ 됨: 셸이 &&를 해석해서 두 명령을 차례로 실행
command: ["sh", "-c", "echo hello && sleep 3600"]
```

### 그런데 `command: ['sleep', '1200']`은 왜 잘 되나

`sleep`은 셸 기능이 아니라 **이미지 안에 실제로 있는 프로그램 파일**이기 때문이다.

```bash
k exec <pod> -- which sleep
# /bin/sleep      ← 실행 파일이 진짜로 있음
```

`command: ['sleep', '1200']`이면 컨테이너 런타임은 이렇게 한다.

```
1. PATH(/usr/local/bin:/usr/bin:/bin ...)에서 "sleep" 파일을 찾음 → /bin/sleep
2. 그 프로그램을 인자 "1200"과 함께 바로 실행
```

셸을 거치지 않아도 **프로그램 이름 + 인자**만 있으면 실행할 수 있다. 그래서 아래 둘은 결과가 같다(둘 다 20분 동안 자고 끝남). 차이는 중간에 sh를 한 번 거치느냐뿐이라 시험에서는 둘 중 아무거나 써도 된다.

```yaml
command: ["sleep", "1200"]              # sleep 프로그램을 바로 실행
command: ["sh", "-c", "sleep 1200"]     # sh를 띄우고, sh가 sleep을 실행
```

| 명령 | sh 없이 | 이유 |
|---|---|---|
| `['sleep', '1200']` | ✅ | `/bin/sleep` 프로그램이 있음 |
| `['echo', 'hello']` | ✅ | `/bin/echo` 프로그램이 있음 |
| `['echo', 'hi', '&&', 'sleep', '10']` | ❌ | `&&`는 셸 문법 |

### 셸 문법 = 셸(sh, bash, zsh)이 직접 해석하는 특수 기호와 명령

프로그램에 그대로 전달되지 않고, 셸이 중간에서 의미를 바꿔 처리한다.

```bash
sleep 1200
# "sleep" 프로그램 + 인자 "1200" → 셸이 할 일 없음, 그냥 전달

echo hi && sleep 1200
# "&&"는 어떤 프로그램의 인자도 아님
# 셸이 "앞 명령 성공하면 뒤 명령 실행"으로 해석 → 셸 문법
```

| 문법 | 뜻 | 예시 |
|---|---|---|
| `&&` | 앞이 성공하면 뒤 실행 | `mkdir /data && touch /data/a` |
| `;` | 앞 결과와 상관없이 뒤 실행 | `date; sleep 5` |
| `\|` (파이프) | 앞 출력을 뒤 입력으로 | `cat log \| grep ERROR` |
| `>` / `>>` | 출력을 파일에 쓰기 / 이어 쓰기 | `echo hi > /tmp/a.txt` |
| `$변수` | 변수 값으로 바꾸기 | `echo $HOSTNAME` |
| `&` | 백그라운드 실행 | `sleep 600 &` |
| `*` | 파일 이름 패턴 | `ls /tmp/*.log` |
| `while`, `for`, `if` | 반복, 조건 | `while true; do date; sleep 5; done` |
| `cd`, `export` | 셸 내장 명령 (프로그램 파일이 없음) | `cd /tmp` |

### 기준은 "Pod 안이냐 밖이냐"가 아니다

헷갈렸던 질문: "Pod 안에서 실행되려면 `sh -c`를 해야 하고, 밖에서 실행되는 명령은 `sh -c` 없어도 된다는 말이야?"
→ **아니다.** 기준은 셸 문법을 쓰느냐다.

| | 셸 문법 없음 (`sleep 1200`) | 셸 문법 있음 (`echo hi && sleep 10`) |
|---|---|---|
| YAML `command` | `sh -c` 없어도 됨 | **`sh -c` 필요** |
| `k exec` | `sh -c` 없어도 됨 | **`sh -c` 필요** |
| 내 터미널(Mac) | 그냥 됨 | 그냥 됨 |

- **내 터미널**: 셸을 "안 쓰는" 게 아니라 **이미 셸(zsh) 안에 있어서** 따로 부를 필요가 없다. 내가 치는 모든 명령은 zsh가 먼저 해석하니까, `sh -c`를 붙인 것과 같은 상태다.
- **YAML `command`**: 셸이 없는 상태에서 프로그램을 바로 실행한다. 그래서 셸 문법이 필요하면 직접 `sh -c`로 셸을 불러와야 한다.

```
내 터미널 = 이미 셸 안     → 그냥 치면 됨
YAML      = 셸 없음       → 셸 문법 쓸 때만 sh -c로 셸을 불러옴
```

### ⚠️ 진짜 함정: `k exec` + `$변수`

`k exec`는 명령을 **내 터미널에서 친다**는 게 문제다. 셸 문법을 그대로 쓰면 **내 터미널의 셸이 먼저 가로채서** 엉뚱한 결과가 나온다.

```bash
k exec mypod -- echo $HOSTNAME
# → 내 터미널 쪽 셸이 먼저 치환한 값이 넘어감 (Pod의 호스트 이름이 아님)

k exec mypod -- sh -c 'echo $HOSTNAME'
# → Pod의 호스트 이름 (작은따옴표라 내 셸은 손대지 않고, Pod 안의 sh가 치환)
```

- 💡 리다이렉트도 똑같다. `k exec mypod -- echo hi > a.txt`는 Pod가 아니라 **내 컴퓨터**에 `a.txt`를 만든다. Pod 안에 쓰려면 `k exec mypod -- sh -c 'echo hi > /tmp/a.txt'`.

### 💡 덧붙임: Dockerfile ↔ Pod 필드 대응 (시험 단골)

| Dockerfile | Pod YAML | `docker run`에서 덮어쓰기 |
|---|---|---|
| `ENTRYPOINT` | `command` | `--entrypoint` |
| `CMD` | `args` | 이미지 이름 뒤에 오는 인자 |

```yaml
# 이미지가 ENTRYPOINT ["sleep"], CMD ["5"] 라면
spec:
  containers:
  - name: ubuntu
    image: ubuntu-sleeper
    args: ["10"]        # CMD만 덮어씀 → sleep 10
```

- `args`, `command`의 값은 **문자열 배열**이다. 숫자도 따옴표로 감싼다(`["10"]`). `[10]`이라고 쓰면 에러.
- 명령형으로 만들 때:

```bash
k run nginx --image=nginx -- <arg1> <arg2>              # 기본 command는 그대로, args만 지정
k run nginx --image=nginx --command -- <cmd> <arg1>     # command 자체를 지정
```

## 🧪 랩 오답

아직 없음. 새 오답은 [템플릿](../README.md#오답-추가하는-법)대로 여기에 추가.
