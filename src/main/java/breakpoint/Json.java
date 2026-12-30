package breakpoint;

import java.util.Collection;
import java.util.Locale;

/** 보내기 전용 JSON. 라이브러리 없이 쓸 만큼만 만든다. */
final class Json {

    private final StringBuilder out = new StringBuilder("{");

    static Json of(String type) {
        return new Json().put("t", type);
    }

    Json put(String key, Object value) {
        if (out.length() > 1) out.append(',');
        quote(out, key);
        out.append(':');
        write(out, value);
        return this;
    }

    private static void write(StringBuilder out, Object value) {
        if (value == null || value instanceof Boolean || value instanceof Integer || value instanceof Long) {
            out.append(value);
        } else if (value instanceof Number) {
            out.append(String.format(Locale.ROOT, "%.2f", ((Number) value).doubleValue()));
        } else if (value instanceof Collection) {
            out.append('[');
            boolean first = true;
            for (Object item : (Collection<?>) value) {
                if (!first) out.append(',');
                write(out, item);
                first = false;
            }
            out.append(']');
        } else if (value instanceof Json) {
            out.append(value);
        } else {
            quote(out, value.toString());
        }
    }

    private static void quote(StringBuilder out, String text) {
        out.append('"');
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 0x20 || c == 0x2028 || c == 0x2029) out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        out.append('"');
    }

    @Override
    public String toString() {
        return out + "}";
    }
}
