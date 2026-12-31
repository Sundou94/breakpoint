package breakpoint;

import java.util.ArrayList;
import java.util.List;

/** 새 프로젝트를 만들 때 고르는 틀. 이름과 설명을 바꾸려면 여기만 고치면 된다. */
enum Template {

    QUERY("퍼킹쿼리인젝션", "바둑판 길. 사거리마다 사방에서 만남", "feature/query-injection", "src/main/resources/query.sql"),
    LEGACY("스파게티레거시", "구불구불한 미로. 막다른 길과 모퉁이가 많음", "refactor/early-return", "src/main/java/breakpoint/SessionService.java"),
    INDENT("들여쓰기지옥", "탁 트인 벌판. 몸을 숨길 짧은 벽만 있음", "chore/split-config", "src/main/resources/application.yml"),
    LOGS("로그폭주", "끝까지 이어지는 긴 복도. 라이플이 유리함", "fix/log-level", "server.log"),
    CALLBACK("콜백지옥", "겹겹이 둘러싼 방. 황금똥이 한가운데 몰림", "feature/async-await", "src/main/resources/orders.js"),
    WAREHOUSE("머지컨플릭트", "팀전. 방과 복도로 된 건물 안, 긴 통로 셋. 아이템 없음", "feature/warehouse", "src/main/resources/inventory.py", true);

    final String title;
    final String note;
    final String branch;
    /** 벽에 쓰는 글이 들어 있는 파일. 편집기 탭에도 이 이름이 나온다. */
    final String file;
    /** 두 팀으로 나눠 싸우는 지도인가. */
    final boolean teams;

    Template(String title, String note, String branch, String file) {
        this(title, note, branch, file, false);
    }

    Template(String title, String note, String branch, String file, boolean teams) {
        this.title = title;
        this.note = note;
        this.branch = branch;
        this.file = file;
        this.teams = teams;
    }

    static Template of(int index) {
        return values()[Math.max(0, Math.min(values().length - 1, index))];
    }

    /** 고르는 화면에 쓸 목록. 생김새는 두 칸을 하나로 줄여 보낸다. */
    static Json catalog() {
        List<Json> list = new ArrayList<>();
        for (Template each : values()) {
            list.add(new Json().put("title", each.title).put("note", each.note).put("file", each.file).put("teams", each.teams).put("sketch", new Document(each, 7).sketch()));
        }
        return Json.of("catalog").put("templates", list);
    }
}
