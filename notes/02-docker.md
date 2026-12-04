# 02. Docker

> **한 줄 요약**: FROM으로 시작해서 WORKDIR로 자리 잡고, COPY로 넣고, RUN으로 빌드하고, CMD로 실행한다. `RUN`은 빌드할 때 한 번, `CMD`/`ENTRYPOINT`는 컨테이너가 뜰 때마다.

## 개념

### Dockerfile은 "빌드할 때"와 "컨테이너를 띄울 때"로 나뉜다

위에서 아래로 순서대로 실행된다.

```dockerfile
FROM eclipse-temurin:17-jre        # 1
WORKDIR /app                       # 2
COPY build/libs/app.jar .          # 3
RUN echo "빌드 중 실행되는 명령"     # 4
CMD ["java", "-jar", "app.jar"]    # 5
```

| 언제 | 명령 | 하는 일 |
|---|---|---|
| 빌드할 때 (`docker build`) | `FROM` | 베이스 이미지를 정한다. 모든 것의 출발점 |
| | `WORKDIR` | 이후 명령들의 기준 디렉터리를 정한다. 없으면 만든다 |
| | `COPY` | 내 컴퓨터(빌드 컨텍스트)의 파일을 이미지 안으로 넣는다. 대상 경로가 상대 경로면 WORKDIR 기준 → 위 예시에선 `/app/app.jar` |
| | `RUN` | 빌드 중에 명령을 실행하고, 그 결과를 이미지 레이어로 저장한다. 패키지 설치 같은 게 여기 들어간다 |
| 컨테이너 실행할 때 (`docker run`) | `CMD` / `ENTRYPOINT` | 컨테이너가 **시작될 때마다** 실행되는 명령. 빌드 중에는 실행되지 않는다 |

- WORKDIR는 COPY나 RUN보다 먼저 써야 그 경로가 적용된다.
- 자주 안 바뀌는 단계를 위쪽에 두면 빌드 캐시를 더 잘 쓴다.

예를 들어 flask 앱의 Dockerfile이라면:

| 명령 | 언제 실행되나 | 하는 일 |
|---|---|---|
| `RUN pip install flask` | 이미지를 빌드할 때(`docker build`) 한 번 | 이미지 안에 flask를 미리 설치해 둠 |
| `ENTRYPOINT ["python", "app.py"]` | 컨테이너가 시작될 때마다(`docker run`) | 앱 실행 |

- 💡 Pod YAML의 `command`/`args`가 이 `ENTRYPOINT`/`CMD`를 덮어쓴다 → [03. command · args · 셸](03-command-shell.md)

### `docker build -t`: 이미지에 이름 붙이기

`-t`는 `--tag`의 줄임말로, 만들 이미지에 **이름(과 태그)을 붙이는 옵션**이다.

```bash
docker build -t webapp-color .
docker build --tag webapp-color .    # 같은 뜻
```

`-t`를 안 붙이면 이미지는 만들어지지만 **이름 없는 이미지**가 된다. ID로만 구분해야 해서 쓰기 불편하다.

```bash
docker build .
docker images
# REPOSITORY   TAG      IMAGE ID
# <none>       <none>   a1b2c3d4e5f6    ← 이름도 태그도 없음
```

`-t` 값의 형식:

```
-t  이름:태그
    ────  ──
    필수   생략하면 latest
```

- 💡 마지막 `.`은 빌드 컨텍스트(Dockerfile과 COPY할 파일들이 있는 디렉터리)다.

### 포트 매핑 `-p 호스트포트:컨테이너포트`

호스트는 Docker가 돌아가는 컴퓨터이고, 컨테이너는 그 컴퓨터 안에 격리된 작은 공간이다. 둘은 **네트워크가 분리돼 있어서 각자 포트 번호를 따로 가진다.**

```
호스트 (docker-host 서버)          ← 밖에서 접속할 수 있는 컴퓨터
│  포트 8282 ──┐  -p 8282:8080 으로 뚫은 통로
│              ▼
└── 컨테이너 (격리된 공간)
       포트 8080  ← 앱(app.py)이 듣고 있는 포트
```

```bash
docker run -p 8282:8080 webapp-color
```

- **앞이 호스트, 뒤가 컨테이너.** 밖에서는 `호스트:8282`로 접속하고, 안에서는 앱이 8080을 듣고 있다.

### 이미지(컨테이너)의 OS 확인

```bash
cat /etc/os-release                           # 컨테이너 안에서
docker run python:3.6 cat /etc/os-release     # 💡 이미지를 바로 띄워서 확인
k exec <pod> -- cat /etc/os-release           # 💡 Pod 안에서
```

`NAME`, `VERSION` 줄을 보면 베이스 OS(Debian, Alpine 등)를 알 수 있다.

## 🧪 랩 오답

아직 없음. 새 오답은 [템플릿](../README.md#오답-추가하는-법)대로 여기에 추가.
