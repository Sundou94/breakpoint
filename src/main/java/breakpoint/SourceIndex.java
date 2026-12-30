package breakpoint;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/** 화면에 쓸 줄 모음. 이 프로젝트의 자바 파일에서 코드 줄과 주석 줄을 모은다. */
final class SourceIndex {

    static final List<String> CODE = new ArrayList<>();
    static final List<String> NOTES = new ArrayList<>();

    /** 뜻이 너무 드러나는 주석은 배경에 쓰지 않는다. */
    private static final Pattern TELLING = Pattern.compile(".*(탱크|포탄|포신|발사|쏘|쏜|맞|봇|판 |한 판|피해|체력|태풍|날씨|바람|비가|눈은|눈이|땅|하늘|무기|아이템|폭발|터|게임|승패|안개|소용돌이|기어|연료|딱딱|점수|쓰러|날아|갇히|비탈|기어|조준).*");

    private static final Pattern LOUD = Pattern.compile("(?i).*(tank|weapon|kettle|beetle|crawler|walker|typhoon|gale|shield|boom|fire|firewall|kills|deaths|terminate|foe|flying|climb|fallspeed|wreck|bore|miss|kill|spawn|armed|suspend|jump|hop\\b|boom|fire|grounded).*");

    static {
        Set<String> code = new LinkedHashSet<>(), notes = new LinkedHashSet<>();
        for (String path : WebServer.PROJECT) {
            if (path.endsWith(".java")) read(path, code, notes);
        }
        CODE.addAll(code);
        NOTES.addAll(notes);
        if (CODE.isEmpty()) CODE.addAll(Collections.nCopies(1, "private final List<Member> members = new ArrayList<>();"));
        if (NOTES.isEmpty()) NOTES.add("TODO");
    }

    private SourceIndex() {
    }

    private static void read(String path, Set<String> code, Set<String> notes) {
        byte[] bytes;
        try {
            bytes = WebServer.source(path);
        } catch (IOException unreadable) {
            return;
        }
        if (bytes == null) return;
        for (String raw : new String(bytes, StandardCharsets.UTF_8).split("\r?\n")) {
            String line = raw.trim().replaceAll(" {2,}", " ");
            boolean plain = line.chars().allMatch(c -> c >= 32 && c < 127);
            if (TELLING.matcher(line).matches() || LOUD.matcher(line).matches()) continue;
            if (line.startsWith("* ") && line.length() > 8) notes.add(line.substring(2));
            else if (line.startsWith("/** ")) notes.add(line.substring(4).replace(" */", ""));
            else if (plain && line.length() >= 6 && !line.startsWith("import ") && !line.startsWith("package ") && !line.startsWith("\"") && !line.startsWith("JAVA +") && !line.startsWith("*") && !line.startsWith("/")) code.add(line);
        }
    }
}
