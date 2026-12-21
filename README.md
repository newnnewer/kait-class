# KAIT-CLASS

**컴퓨팅 사고력이 자라는 특별한 프로그래밍 수업**

학생이 코드를 **직접 입력**해 문제를 푸는 **공교육의 정보수업**을 위한 도구입니다.

학생들이 AI 가 만든 코드를 붙여넣어 문제를 푸는 일이 늘었습니다.
KAIT-CLASS 는 AI 사용 자체를 막으려는 것이 아니라, **코드를 직접 손으로 입력하여 자신의 생각을 프로그래밍 언어로 잘 표현할 수 있도록** 하기 위해 만들었습니다.


---


## 주요 기능

- **문제 풀이와 자동 채점** — Python, C 등 여러 언어를 지원합니다.
- **수업과 평가** — 반별로 공개하고 기간을 정합니다.
  - 수업: 붙여넣기 제한을 설정할 수 있습니다.
  - 평가: 붙여넣기는 언제나 막고, **정해진 횟수만큼 통과**해야 완료입니다.
    한 번 통과하면 입력란과 되돌리기 기록이 비워져 **코드를 다시 입력해야** 합니다.
  - 평가는 **기간 안에서만** 문제가 보이고, 문제 목록과 문제 화면에 **남은 시간**이 나옵니다.
  - **평가 부정행위 방지** — 허용 IP · 입장 코드 · 엄격 모드(한 계정은 한 곳에서만, 접속 · 화면 이탈 기록).
    기록은 현황 화면의 '살펴볼 점'에서 봅니다.
  - **문제별 사용 금지 단어** — 예를 들어 정렬 문제에서 `sort` 를 못 쓰게 합니다.
- **진행 현황** — 학생별 완료 여부, 제출 기록, 입력 통계, 현황표 내려받기
- **회원** — CSV 로 반 학생 일괄 등록, 회원가입(승인제 적용 가능)
- **문제 관리** — 마크다운 문제 설명, 테스트케이스, 번호 일괄 수정, FPS XML 가져오기·내보내기
- **운영** — 공지, 사이트 이름·로고, 채점 대기열 확인과 재채점, 언어 관리
- **테마와 어두운 화면** — 운영자가 사이트의 모습을 고릅니다(기본 · 아케이드 · 터미널). 기본 테마에서는 사용자마다 어두운 화면으로 바꿔 쓸 수 있습니다.
- **간단한 설치** — 단 한 줄의 명령어로 설치할 수 있으며, 도메인이 있다면 https(SSL)까지 붙입니다.
- **KAIT-PLAY (코딩 게임)** — 함께 설치되는 팀 코딩 게임입니다. 아래 [KAIT-PLAY](#kait-play-코딩-게임) 를 보세요.


---


## 필요한 것

| 구분 | 사양 |
|---|---|
| CPU | **인텔·AMD (x86_64)** — ARM 기계(라즈베리파이, 애플 실리콘 등)에서는 채점 엔진이 동작하지 않습니다. |
| 메모리 | 2GB 에서도 동작합니다. **100명 이상이 동시에 참가하는 대회를 열려면 4GB 이상 권장** |
| 디스크 | 여유 20GB 이상 |
| OS | **Ubuntu 24.04 LTS** — 새로 설치한 깨끗한 상태를 권합니다. |

### 어떤 우분투를 설치할까요?

-  무선 환경에서 운영할 때 설치에 용이한 **우분투 데스크톱**을 적극 추천합니다.
-  설치 화면에서는
`Install third-party software for graphics and Wi-Fi hardware` 에 **체크**하고,
설치 뒤 뜨는 **소프트웨어 업데이트 창은 누르지 마세요** (설치 스크립트가 필요한 기능을 설치합니다).


---


## 설치

터미널을 열고 한 줄을 실행합니다.

```bash
wget -qO- https://raw.githubusercontent.com/newnnewer/kait-class/main/get.sh | sudo bash
```

**KAIT-PLAY(코딩 게임) 없이 KAIT-CLASS 만** 설치하려면 끝에 `-s -- --class-only` 를 붙입니다.

```bash
wget -qO- https://raw.githubusercontent.com/newnnewer/kait-class/main/get.sh | sudo bash -s -- --class-only
```

> 한 줄 설치가 안 되면 [Releases](https://github.com/newnnewer/kait-class/releases) 에서 **Source code (zip)** 을 받아 홈 폴더에 풀고, 그 폴더에서 `sudo bash install.sh` (KAIT-CLASS 만이면 `--class-only`).

- 중간에 **재부팅**을 묻습니다. 재부팅 뒤 터미널을 열면 나오는 안내대로 **같은 명령을 한 번 더** 치면 나머지가 설치됩니다.
- 처음 설치는 10~30분 걸립니다. 끝나면 접속 주소가 나옵니다.
- 설치 맨 끝에 **관리자(`admin`) 비밀번호**와 **KAIT-PLAY 교사 화면 비밀번호**를 묻습니다(6자 이상, 입력하는 글자는 화면에 보이지 않음).
  그때 정하지 않았거나 잊었다면 아래 명령으로 관리자 비밀번호를 정합니다.
  ```bash
  cd /var/www/html && sudo -u www-data php reset-admin.php
  ```
  로그인한 뒤 **운영 > 설정** 에서 사이트 이름과 로고를 바꿀 수 있습니다.


---


## 도메인과 https

도메인이 있다면 무료 인증서(Let's Encrypt)를 받아 https 로 운영할 수 있습니다.
**도메인이 없으면 이 절은 건너뛰세요.** `http://IP주소` 로도 동작합니다.

1. **도메인 연결** — 도메인 관리 화면에서 A 레코드를 이 서버의 **공인 IP** 로 설정합니다.
   (공유기 내부에 설치했다면 `192.168…` 이 아니라 공유기 외부 주소)
2. **80·443 번 열기** — 공유기라면 포트포워딩, 클라우드라면 콘솔 방화벽
3. **실행** (설치한 폴더에서)
   ```bash
   sudo bash install.sh --domain class.example.kr --email 나@example.com
   ```

- 메일은 인증서가 곧 만료될 때 Let's Encrypt 가 알려 주는 데만 쓰입니다.
- 인증서는 우분투가 **자동으로 갱신**합니다.
- 도메인을 기억하므로, 다음 업데이트부터는 옵션 없이 실행하면 됩니다.
- 인증서를 받지 못해도 설치는 멈추지 않습니다. 사이트는 http 로 동작하고, 끝 화면에 원인이 나옵니다.

그 밖의 옵션은 `sudo bash install.sh --help` 로 볼 수 있습니다.


---


## 업데이트

**한 줄 설치를 다시 실행**하면 됩니다. 이미 설치된 서버에서는 무엇을 업데이트할지 번호로 묻습니다.

```
    1) KAIT-CLASS + KAIT-PLAY   ← 기본
    2) KAIT-CLASS 만
    3) KAIT-PLAY 만
```

- 설정, 올린 이미지, DB(학생·제출 기록)는 **그대로** 남습니다. 몇 분이면 끝납니다.
- 바뀐 화면이 안 보이면 브라우저에서 `Ctrl+F5`
- 바뀐 내용은 [CHANGELOG.md](CHANGELOG.md) 에 있습니다.

> **2.0 으로 올릴 때** — 화면은 그대로이고(기본 테마), 테마는 운영 › 설정에서 고릅니다. `style.css` 를 고쳐 쓰고 있었다면 [CHANGELOG.md](CHANGELOG.md) 의 '고쳐 쓰는 분께'를 먼저 보세요.
>
> **KAIT-CLASS 를 고쳐 쓰고 있다면 3번**을 고르세요. KAIT-CLASS 를 업데이트하면 고친 내용이 새 소스로 바뀝니다.
> 실수했더라도 바로 전 웹 폴더가 `/var/backups/kait-class/` 에 남습니다.

묻지 않고 정하는 옵션 등은 `sudo bash install.sh --help` 로 볼 수 있습니다.


---


## KAIT-PLAY (코딩 게임)

반 학생들이 팀을 나누어 겨루는 **팀 코딩 게임**입니다 — **블록 러시**(팀마다 맵을 먼저 다 깨기) · **플립 배틀**(빨강 · 파랑 두 팀이 맵 하나에서 블록 뒤집기). KAIT-CLASS 와 함께 설치되며, 주소는 언제나 **KAIT-CLASS 주소 뒤의 `/play/`** 입니다.

| | 주소 |
|---|---|
| 학생 | `http(s)://주소/play/` — 계정 없이 닉네임과 캐릭터를 골라 들어갑니다 |
| 교사 화면 | `http(s)://주소/play/teacher` — 공식전 만들기(공식전 코드), 팀 편성, 문제 은행, 지난 기록 |
| 전광판 | 교사 화면의 **전광판 열기** — 프로젝터용 |

- 키보드로만 움직이고, 블록을 점유해 코드를 입력합니다.
  - **블록 러시**: 팀원이 맵 하나를 함께 깹니다. 보스 블록(문제 풀이 / 타이핑)을 잡으면 아이템을 얻습니다.
  - **플립 배틀**: 두 팀이 맵 하나를 같이 쓰며 상대 색 블록의 코드를 쳐서 우리 색으로 뒤집습니다. 게임 시간이 끝났을 때 블록이 많은 팀이 이깁니다.
- **공식전**(교사가 만들고 공식전 코드로 입장, 여러 팀 경쟁)과 학생이 여는 **자유 플레이**가 있습니다. 공식전은 교사가 블록 러시 / 플립 배틀을 고르고, 자유 플레이는 로비의 **블록 러시** · **플립 배틀** 칸에서 방을 엽니다(블록 러시는 팀을 **협동** · 2 · 3 · 4팀 중에서 — 협동은 다 같이 한 판을).
- KAIT-CLASS 위쪽 메뉴에 **KAIT-PLAY** 링크가 생깁니다 (새 탭). **운영 > 설정** 에서 숨길 수 있습니다.
- **교사 화면 비밀번호는 KAIT-CLASS 관리자 비밀번호와 따로**입니다. 설치 맨 끝에 직접 정하고(그냥 Enter 를 치면 자동으로 만들어 보여 줌), 교사 화면에서 바꿀 수 있습니다.
  잊었다면: `sudo docker exec kait-play node scripts/admin-password.js`
- 게임 서버는 Docker 컨테이너 하나(`kait-play`, `/opt/kait-play`)로 돌아가며, 바깥에서는 nginx 를 거쳐서만 들어옵니다.
- **KAIT-PLAY 만 새 버전으로 바꿀 때**는 새 소스 폴더에서 `sudo bash install.sh --play-only` (KAIT-CLASS 1.1 이하가 설치된 서버에 더할 때는 `sudo bash play/install.sh`)
- 진행 중인 게임은 서버 메모리에만 있습니다. **수업 중에는 설치·업데이트·재시작을 하지 마세요.**

자세한 내용은 [play/README.md](play/README.md) 에 있습니다.


---


## 쓰실 때 알아 둘 것

- **노트북을 서버로 쓸 때** — 설치 스크립트가 절전을 막아 둡니다. 덮개를 닫아도 절전모드로 진입하지 않습니다.
- **백업** — 수행평가 기록이 쌓이면 DB 파일(`/var/www/kait-class-data/kait-class.db`)을 주기적으로 다른 곳에 복사해 두세요.
  KAIT-PLAY 기록·문제 은행은 `/opt/kait-play/data/` 에 있습니다 (`sudo bash /opt/kait-play/deploy/backup.sh`).
- 관리자 비밀번호를 잊었다면 위의 `reset-admin.php` 를 다시 실행하면 됩니다.


---


## 문제가 생겼을 때

설치가 멈추면 화면에 **멈춘 단계, 기록 마지막 부분, 다시 실행할 명령**이 나옵니다.
원인을 고친 뒤 같은 명령을 다시 실행하면 이어서 진행합니다.

| 멈춘 곳 | 흔한 원인 |
|---|---|
| 1 설치 환경 확인 | 학교·기관 와이파이의 로그인·보안 장비, ARM 기계, 소스를 `/tmp` 에 풂 |
| 5 Docker | snap 으로 설치한 docker → `sudo snap remove docker` |
| 6 방화벽 | SSH 포트를 찾지 못함 → `sudo ufw allow <포트>/tcp` 후 다시 |
| 7 채점 엔진 | `toomanyrequests` → Docker Hub 받기 횟수 제한. 시간을 두고 다시 |
| 9 웹 서버 | apache2 가 실행 중 → `sudo systemctl disable --now apache2` |
| 14 KAIT-PLAY | `toomanyrequests`(Docker Hub 제한)·인터넷 연결. **KAIT-CLASS 는 정상 설치됩니다.** 나중에 `sudo bash install.sh --play-only` |

전체 기록:

```bash
sudo less /var/log/kait-class-install.log
```


---


## 이용 조건

KAIT-CLASS 는 **[PolyForm Noncommercial 1.0.0](LICENSE)** 으로 소스를 공개합니다.
소스는 공개되어 있지만 상업적 이용을 금지하므로 오픈소스 소프트웨어는 아닙니다.

| 할 수 있는 것 | 할 수 없는 것 |
|---|---|
| 학교의 수업과 교육활동 (학교에서 운영하는 방과후학교 포함) | 학원·교습소 등 영리 교육사업자의 사용 |
| 교사·개인의 비상업 운영 | 수강료를 받는 강좌·캠프·특강 |
| 수정, 수정본 배포 (표기 유지) | 판매, 설치·호스팅·운영 대행, 기업의 영리 이용 |

- 화면 꼬리말의 **저작권 표기를 지울 수 없습니다.**
- 상업적 이용을 허용하지 않습니다.

자세한 내용: [이용 조건 안내](LICENSE-안내.md)


---


## 만든 곳

© 2026 [한국정보교사연합회(KAIT)](https://kait.re.kr) · [newnnewer](https://github.com/newnnewer)
문의: <newnnewer@gmail.com>


---


### 사용된 외부 도구

| 부품 | 쓰임 | 라이선스 |
|---|---|---|
| [Judge0](https://judge0.com/) | 채점 엔진 (설치할 때 따로 내려받음) | GPL-3.0 |
| [Pretendard](https://github.com/orioncactus/pretendard) | 글꼴 | SIL OFL 1.1 |
| [Do Hyeon](https://fonts.google.com/specimen/Do+Hyeon) · [나눔고딕코딩](https://fonts.google.com/specimen/Nanum+Gothic+Coding) | 테마 글꼴 (아케이드 · 터미널) | SIL OFL 1.1 |
| [Lucide](https://lucide.dev/) | 테마의 선 아이콘 | ISC |
| [CodeMirror 5](https://codemirror.net/5/) | 코드 편집기 | MIT |
| [Parsedown](https://github.com/erusev/parsedown) | 마크다운 변환 | MIT |
| [Socket.IO](https://socket.io/) | KAIT-PLAY 실시간 연결 | MIT |
| [Node.js](https://nodejs.org/) | KAIT-PLAY 게임 서버 (설치할 때 Docker 이미지로 내려받음) | MIT |
| [JetBrains Mono](https://www.jetbrains.com/lp/mono/) · [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) · [Archivo](https://fonts.google.com/specimen/Archivo) | KAIT-PLAY 글꼴 | SIL OFL 1.1 |

파일별 설명은 [docs/소스구성.md](docs/소스구성.md) 에 있습니다.


---


### 감사의 글

Online Judge를 개발하고 보급하여 우리나라 정보교육 발전에 크게 기여하셨으며, KAIT-CLASS를 만드는 데 영감을 주신 정종광 선생님, 전현석 선생님, 배준호 선생님께 깊은 존경과 감사의 말씀을 전합니다.
