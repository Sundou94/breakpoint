package breakpoint;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/** 화면에 쓸 줄 모음. 이 프로젝트의 자바 파일에서 코드 줄을 모은다. */
final class SourceIndex {

    static final List<String> CODE = new ArrayList<>();

    /** 뜻이 너무 드러나는 줄은 쓰지 않는다. */
    private static final Pattern LOUD = Pattern.compile("(?i).*(weapon|typhoon|gale|shield|firewall|kill|death|terminate|foe|miss|spawn|armed|suspend|hop\\b|fire|grenade|rifle|bullet|shot|shoot|trigger|toss|blast|boom|damage|hurt|aim|target|enemy|stream\\(\"|pointer\\().*");

    static {
        Set<String> code = new LinkedHashSet<>();
        for (String path : WebServer.PROJECT) {
            if (path.endsWith(".java")) read(path, code);
        }
        CODE.addAll(code);
        if (CODE.isEmpty()) CODE.addAll(Collections.nCopies(1, "private final List<Member> members = new ArrayList<>();"));
    }

    private SourceIndex() {
    }

    private static void read(String path, Set<String> code) {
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
            if (LOUD.matcher(line).matches()) continue;
            if (plain && line.length() >= 6 && !line.startsWith("import ") && !line.startsWith("package ") && !line.startsWith("\"") && !line.startsWith("JAVA +") && !line.startsWith("*") && !line.startsWith("/")) code.add(line);
        }
    }
}
