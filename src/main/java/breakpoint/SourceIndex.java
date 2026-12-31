package breakpoint;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** 화면에 쓸 줄 모음. 틀마다 정해진 파일에서 줄을 모은다. */
final class SourceIndex {

    private static final Map<Template, List<String>> LINES = new EnumMap<>(Template.class);

    /** 뜻이 너무 드러나는 줄은 쓰지 않는다. */
    private static final Pattern LOUD = Pattern.compile("(?i).*(weapon|typhoon|gale|shield|firewall|kill|death|terminate|foe|miss|spawn|armed|suspend|hop\\b|fire|grenade|rifle|bullet|shot|shoot|trigger|toss|blast|boom|damage|hurt|aim|target|enemy|sniper|attack|defen|explo|holder|errand|fuse|radar|team|ally|allies|hostile|squad|revive|stream\\(\"|pointer\\().*");

    static {
        for (Template each : Template.values()) {
            Set<String> found = new LinkedHashSet<>();
            boolean java = each.file.endsWith(".java");
            for (String path : WebServer.PROJECT) {
                if (java ? path.endsWith(".java") : path.equals(each.file)) read(path, java, found);
            }
            LINES.put(each, found.isEmpty() ? Collections.nCopies(1, "return value;") : new ArrayList<>(found));
        }
    }

    private SourceIndex() {
    }

    static List<String> lines(Template template) {
        return LINES.get(template);
    }

    private static void read(String path, boolean java, Set<String> found) {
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
            if (plain && line.length() >= 5 && !(java && dull(line))) found.add(line);
        }
    }

    private static boolean dull(String line) {
        return LOUD.matcher(line).matches() || line.matches("(import |package |\"|JAVA \\+|\\*|/).*");
    }
}
