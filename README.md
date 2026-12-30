# breakpoint

IDE처럼 보이는 여러 명 접속 포격 게임. 프로토타입 0.3

## 켜기

Java 11 이상이면 됩니다. 다른 설치는 없습니다.

- Windows: start.bat 더블클릭
- macOS, Linux: ./start.sh
- 포트를 바꾸려면: java -jar breakpoint.jar 9000

켜면 창에 주소가 두 줄 나옵니다.

    This computer : http://localhost:8787
    Same network  : http://192.168.0.12:8787

같은 와이파이나 사내망에 있는 사람은 Same network 주소를 브라우저에 넣으면 됩니다.
Windows가 방화벽 허용을 물으면 개인 네트워크를 허용해야 다른 컴퓨터가 들어올 수 있습니다.
주소를 아는 사람은 누구나 들어올 수 있으니 믿을 수 있는 네트워크에서만 켜세요.

## 하는 법

- 이동: 왼쪽, 오른쪽 화살표
- 포신 각도: 위, 아래 화살표
- 발사: 스페이스를 누르고 있다가 떼기
- 무기: 1 Main, 2 ForkJoin(세 갈래), 3 GarbageCollector(땅을 뚫음)
- 아이템: 4, 5 (쏘기 전에, 한 판에 한 번씩)
- 채팅: Enter, 닫기는 빈 칸에서 Enter
- 게임 숨기기: Esc (다시 누르면 돌아옴)
- 전장 둘러보기: 마우스로 끌거나 휠

처음 창에서 이름을 쓰고 새 방을 만들거나 열린 방을 고릅니다.
그다음 탱크 하나와 아이템 두 개를 고르고 Apply(준비) 또는 Run(시작)을 누릅니다.
다음 판 전에 바꾸려면 위쪽 실행 구성을 눌러 Edit Configurations를 고르세요.

두 명부터 시작합니다. 혼자라면 벌레 아이콘으로 연습 상대를 부르세요.
끊긴 사람은 8초 안에 새로 고치면 이어서 할 수 있습니다.

## 눈에 띄지 않게

전장은 소스 파일처럼 생겼습니다. 색이 있는 코드 글자는 땅이고, 초록과 회색 주석, 빈칸은 하늘입니다.
탱크는 글자 한두 개 크기입니다. 게임 정보는 편집기에 원래 있는 표시로만 나옵니다.

- 옅은 네모가 둘러진 것: 내 탱크. 내 차례에는 왼쪽에 커서가 깜빡임
- 밝은 줄: 지금 차례인 탱크가 선 줄
- 줄 끝 흐린 글자: 이름과 체력, 방금 받은 피해
- 줄 번호 옆 파란 막대: 터진 줄. 빨간 점은 탱크가 사라진 줄
- 탱크 앞 점 여섯 개: 조준 방향. 밑줄 길이: 모으는 힘
- 오른쪽 위: 남은 수, 바람, 날씨. 오른쪽 아래 끝: 남은 시간

Esc를 누르면 탱크까지 모두 사라지고 진짜 소스와 서버 로그만 남습니다.
채팅을 쓰던 중이든 힘을 모으던 중이든 바로 듣습니다.
숨긴 동안에도 판은 계속 흐릅니다. 내 차례가 오면 오른쪽 아래 LF가 CRLF로 바뀝니다.

## 탱크

- Beetle: 체력 100, 연료 160
- Crawler: 체력 130, 연료 80
- Kettle: 체력 90, 연료 100, 화력 1.2배
- Walker: 체력 100, 연료 110, 바람에 40% 덜 밀림

## 아이템

- Rerun: 한 번 더 발사
- HotSwap: 체력 35 회복
- @Override: 이번 차례는 바람과 태풍 무시
- Firewall: 다음에 맞는 피해 60% 막기
- Move Refactor: 다른 자리로 순간 이동
- Profiler: 포탄이 떨어질 곳까지 보기

## 날씨

두세 차례마다 바뀝니다.

- clear: 맑음
- gale: 바람 6~8, 글자가 가끔 떨림
- rain: 이동 연료 두 배
- snow: 폭발이 조금 작아짐
- fog: 조준 점선이 짧아짐
- typhoon: 바람 7~10, 연료 두 배, 소용돌이가 포탄을 끌어당김. 흔들리는 글자와 줄 번호 옆 둥근 표시가 그 자리

정해진 날씨로만 하려면 이렇게 켭니다.

    java -Dweather=typhoon,snow -jar breakpoint.jar

## IDE 부품과 게임 기능

- 브랜치 이름: 지도
- 실행 구성과 실행 버튼: 무기와 발사
- 실행 전 작업(Before launch): 아이템
- 환경 변수 WEATHER: 날씨
- 디버그 창: 차례, 각도, 바람, 체력, 전투 기록
- 상태 표시줄 진행 막대: 모으는 힘
- 터미널: 채팅
- 실행 창의 테스트 결과: 순위

## 소스 고치기

IntelliJ에서 이 폴더를 열고 breakpoint.Main을 실행하면 됩니다.
jar를 다시 만들려면 build.bat 또는 build.sh. Maven이 있으면 mvn package도 됩니다.

    SessionRegistry.java  방 목록
    SessionService.java   방 하나의 차례, 아이템, 승패
    PathResolver.java     포탄 길과 피해 계산
    Document.java         글자로 된 지도와 지우기
    SourceIndex.java      지도에 쓸 소스 줄 모으기
    Environment.java      날씨
    Member, Profile, Runner, Task, Worker   사람, 탱크, 무기, 아이템, 연습 상대
    WebServer.java        HTTP와 WebSocket
    web/canvas            전장 그리기
    web/ide               IDE 껍데기

## 글꼴

JetBrains Mono와 Inter를 SIL Open Font License 1.1로 함께 넣었습니다.
원문은 src/main/resources/web/fonts/LICENSE.txt에 있습니다.
이 프로젝트는 JetBrains와 관계가 없으며, 로고와 아이콘은 새로 그렸습니다.
