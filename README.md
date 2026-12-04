# CKAD 오답노트

KodeKloud CKAD 강의(Udemy Labs)의 랩을 풀면서 **몰랐던 개념**과 **틀린 문제**를 모아 둔 노트.
첫 버전은 Notion에 쌓아 둔 랩 스크린샷 67장과 메모를 주제별로 옮겨 정리한 것이다.

- 명령어의 `k`는 `alias k=kubectl`
- ❌ 내 답 · ✅ 정답 · ⚠️ 함정 · 💡 Notion 원본에는 없었지만 같이 알아 두면 좋은 덧붙임

## 목차

| # | 노트 | 키워드 |
|---|---|---|
| 01 | [kubectl 기본기](notes/01-kubectl.md) | exec, logs, 여러 리소스 한 번에 get, `-w`, Pod의 네임스페이스 찾기, `replace --force`, expose |
| 02 | [Docker](notes/02-docker.md) | Dockerfile 빌드 vs 실행, `docker build -t`, `-p` 포트 매핑, `/etc/os-release` |
| 03 | [command · args · 셸](notes/03-command-shell.md) | `sh -c`, 셸 문법, `k exec` + `$변수` 함정, ENTRYPOINT/CMD ↔ command/args |
| 04 | [Secret · 리소스 · 보안 설정](notes/04-secret-resource-security.md) | `data` vs `stringData`, Secret type, `Mi` vs `M`, capabilities(`SYS_TIME`), `automountServiceAccountToken` |
| 05 | [스케줄링](notes/05-scheduling.md) | taint/toleration, nodeAffinity, `operator: Exists` |
| 06 | [Probe · Deployment](notes/06-probe-deployment.md) | readiness vs liveness, `READY 4/4`, RollingUpdate vs Recreate |
| 07 | [Job](notes/07-job.md) | `backoffLimit`, `completions`, `parallelism` |
| 08 | [Service · Ingress](notes/08-service-ingress.md) | Deployment/Service/Ingress 역할, Ingress Controller 찾기, IngressClass, `rewrite-target` |
| 09 | [NetworkPolicy](notes/09-networkpolicy.md) | Ingress/Egress, 화이트리스트, ping(ICMP), egress `to:` + DNS 53, AND vs OR |
| 10 | [스토리지](notes/10-storage.md) | PV/PVC 바인딩 규칙, reclaim policy, pvc-protection, StorageClass, VolumeBindingMode |
| 11 | [kubeconfig · RBAC · 사용자](notes/11-kubeconfig-rbac.md) | context, Role/RoleBinding, `apiGroups: [""]`, ClusterRole, 401 vs 403, `can-i --as` |

## 시험 직전 체크리스트

한 줄씩 읽고 "왜?"가 바로 떠오르지 않으면 링크된 노트로.

1. 문제 맨 위의 context 전환(또는 ssh) 명령부터 실행한다. 다른 클러스터에서 풀면 맞게 풀어도 0점 → [11](notes/11-kubeconfig-rbac.md)
2. `NotFound`가 나오면 `-n <네임스페이스>`를 빠뜨렸는지부터 본다 → [01](notes/01-kubectl.md)
3. `-o wide`는 네임스페이스를 보여 주지 않는다. Pod가 어느 네임스페이스에 있는지는 `k get po -A | grep <이름>` → [01](notes/01-kubectl.md)
4. 떠 있는 Pod는 대부분의 필드를 고칠 수 없다. `k edit`이 거부하면 저장된 `/tmp/kubectl-edit-*.yaml`로 `k replace --force -f` → [01](notes/01-kubectl.md)
5. `command`/`args`는 셸을 거치지 않는다. `&&`, `|`, `>`, `$VAR`를 쓰려면 `sh -c '...'` → [03](notes/03-command-shell.md)
6. `k exec <pod> -- echo $HOSTNAME`의 `$HOSTNAME`은 **내 터미널 셸**이 먼저 바꿔 버린다. `k exec <pod> -- sh -c 'echo $HOSTNAME'` → [03](notes/03-command-shell.md)
7. 메모리 단위 `Mi`(1024²)와 `M`(1000²)는 다르고, 소문자 `m`은 밀리(1/1000)다 → [04](notes/04-secret-resource-security.md)
8. toleration은 "그 노드에 가도 된다"는 허락일 뿐, 그 노드로 **보내지는** 않는다. 보내려면 nodeAffinity → [05](notes/05-scheduling.md)
9. 값이 빈 라벨(`node-role.kubernetes.io/control-plane=`)은 `operator: Exists` → [05](notes/05-scheduling.md)
10. readiness 실패 = 트래픽만 끊김(재시작 없음), liveness 실패 = 컨테이너 재시작 → [06](notes/06-probe-deployment.md)
11. NetworkPolicy에 `ports:`가 있으면 그 포트만 열린다. ping(ICMP)도 막힌다 → [09](notes/09-networkpolicy.md)
12. Egress 규칙은 `from:`이 아니라 `to:`. DNS(53, UDP/TCP)도 열어야 Service 이름으로 접속된다 → [09](notes/09-networkpolicy.md)
13. NetworkPolicy의 `Ingress`는 "들어오는 방향"이라는 뜻일 뿐, `kind: Ingress`와는 무관 → [09](notes/09-networkpolicy.md)
14. Ingress 리소스는 Controller가 있어야 동작한다. 찾기: `k get deploy -A | grep -i -E 'ingress|traefik'` → [08](notes/08-service-ingress.md)
15. PV 바인딩에 이름은 상관없다. 용량·accessModes·storageClassName 등이 맞아야 한다. Pending PVC는 describe의 `Access Modes:`가 비어 있으니 `-o yaml`로 본다 → [10](notes/10-storage.md)
16. Pod가 쓰고 있는 PVC는 지워도 `Terminating`에서 멈춘다(pvc-protection). Pod를 지워야 끝난다 → [10](notes/10-storage.md)
17. Role의 `apiGroups: [""]`는 core 그룹(pods, configmaps, secrets…). nodes·PV처럼 네임스페이스가 없는 리소스는 ClusterRole로 → [11](notes/11-kubeconfig-rbac.md)
18. Kubernetes에는 사용자 객체가 없다. 인증 실패는 401, 권한 없음은 403 → [11](notes/11-kubeconfig-rbac.md)
19. `k auth can-i ... --as <이름>`은 이름에 오타가 있어도 에러 없이 `no`가 나온다 → [11](notes/11-kubeconfig-rbac.md)

## 다시 볼 것

- [ ] [KodeKloud 랩](https://app.kodekloud.com/learn/course/udemy-labs-certified-kubernetes-application-developer/module/36d5e40b-50cf-40e5-ba07-eddc440fa525/lesson/e796ecca-b629-4b60-928a-693a55a99e31)의 7, 8번 다시 풀기 (Notion 메모: "복습필요 7, 8")

## 오답 추가하는 법

1. 주제에 맞는 노트의 `## 🧪 랩 오답` 아래에 템플릿을 붙여 넣고 채운다.
2. 맞는 노트가 없으면 `notes/12-<주제>.md`를 새로 만들고 위 [목차](#목차)에 한 줄 추가한다.
3. 몰랐던 **개념** 자체는 같은 노트의 `## 개념`에 정리하고, 오답에서는 그쪽으로 링크만 건다.

```markdown
### [주제] 한 줄 요약

- **상황**:
- **내 답**: ❌
- **정답**: ✅
- **왜**:
- **다음엔**:
```
