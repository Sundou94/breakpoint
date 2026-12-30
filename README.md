# breakpoint

IDE처럼 보이는 여러 명 접속 포격 게임. 프로토타입 0.1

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
- 채팅: Enter, 닫기는 Esc
- 소스만 보기: Esc (다시 누르면 돌아옴)
- 전장 둘러보기: 마우스로 끌거나 휠

두 명부터 시작합니다. 혼자라면 벌레 아이콘으로 연습 상대를 부르세요.
끊긴 사람은 8초 안에 새로 고치면 이어서 할 수 있습니다.

## IDE 부품과 게임 기능

- 편집기 Arena.java: 전장. 뒤에 비치는 코드는 이 게임의 진짜 소스
- 브랜치 이름: 지도
- 실행 구성과 실행 버튼: 무기와 발사
- 디버그 창: 차례, 각도, 바람, 체력, 전투 기록
- 상태 표시줄 진행 막대: 발사하는 힘
- 터미널: 채팅
- 실행 창의 테스트 결과: 순위
- 가로 스크롤 막대: 전체 지도와 탱크 위치
- 줄 번호 옆 빨간 점: 탱크가 터진 자리

## 소스 고치기

IntelliJ에서 이 폴더를 열고 breakpoint.Main을 실행하면 됩니다.
jar를 다시 만들려면 build.bat 또는 build.sh. Maven이 있으면 mvn package도 됩니다.

    Arena.java       방, 차례, 승패
    Ballistics.java  포탄 길과 피해 계산
    Terrain.java     지도 만들기와 땅 파기
    Bot.java         연습 상대
    WebServer.java   HTTP와 WebSocket
    web/battle       도트 그림, 파티클, 카메라
    web/ide          IDE 껍데기

## 글꼴

JetBrains Mono와 Inter를 SIL Open Font License 1.1로 함께 넣었습니다.
원문은 src/main/resources/web/fonts/LICENSE.txt에 있습니다.
이 프로젝트는 JetBrains와 관계가 없으며, 로고와 아이콘은 새로 그렸습니다.
