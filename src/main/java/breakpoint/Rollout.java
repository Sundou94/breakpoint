package breakpoint;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * 팀전 한 라운드의 진행. 공격팀은 꾸러미 하나를 A나 B 구역에 올려 두고 끝날 때까지 지켜야 하고, 수비팀은 막거나 되돌려야 한다.
 * 쓰러진 사람은 그 라운드에 다시 서지 못한다. 두 팀에 모두 사람이 있어야 시작하고, 그 전에는 자유롭게 다닌다.
 */
final class Rollout {

    static final int ROUND_MILLIS = Integer.getInteger("roundSeconds", 120) * 1000;
    /** 올려 둔 뒤 끝날 때까지. */
    static final int FUSE_MILLIS = Integer.getInteger("fuseSeconds", 35) * 1000;
    static final int DEPLOY_MILLIS = 3_000;
    static final int REVERT_MILLIS = 5_000;
    /** 라운드가 시작되고 이만큼까지는 늦게 와도 바로 참여한다. */
    static final int LATE_MILLIS = 10_000;
    /** 숨기거나 끊긴 채로 이만큼 지나면 그 라운드에서는 빠진 것으로 친다. */
    static final int AWAY_MILLIS = 20_000;
    private static final double REACH = 14;

    /** [이름, 첫 줄, 끝 줄, 첫 칸, 끝 칸]. 수비 쪽 두 방의 바닥이고, 벽이나 상자와 겹치지 않는다. */
    enum Site {
        A(3, 11, 123, 145), B(35, 42, 122, 141);

        final int top, bottom, left, right;

        Site(int top, int bottom, int left, int right) {
            this.top = top;
            this.bottom = bottom;
            this.left = left;
            this.right = right;
        }

        boolean holds(double x, double y) {
            return y >= top * Document.CELL_H && y < bottom * Document.CELL_H && x >= left * Document.CELL_W && x < right * Document.CELL_W;
        }

        Json describe() {
            return new Json().put("name", name()).put("top", top).put("bottom", bottom).put("left", left).put("right", right);
        }
    }

    enum State { NONE, HELD, LOOSE, LIVE }

    private final Random random;
    /** 이번 라운드의 공격팀. 라운드마다 바뀐다. */
    int attackers = 1;
    /** 두 팀이 모두 있어 라운드가 진행 중인가. */
    boolean running;
    State state = State.NONE;
    Member holder;
    double x, y;
    Site site;
    /** 올리거나 되돌리는 중인 사람과, 시작한 때. */
    Member busy;
    long busyAt;
    long endsAt;
    /** 이긴 까닭. 화면이 말로 바꾼다. */
    String reason = "";
    /** 연습 상대들이 이번에 노리는 구역. */
    private Site plan;
    private boolean changed = true;

    Rollout(Random random) {
        this.random = random;
    }

    void begin(boolean ready, long now) {
        running = ready;
        state = State.NONE;
        holder = busy = null;
        site = null;
        reason = "";
        endsAt = now + ROUND_MILLIS;
        plan = Site.values()[random.nextInt(2)];
        changed = true;
    }

    int need(Member p) {
        return p.team == attackers ? DEPLOY_MILLIS : REVERT_MILLIS;
    }

    /** 이긴 팀. 아직이면 0. */
    int step(List<Member> members, Document document, long now) {
        if (state == State.NONE) hand(members);
        if (state == State.HELD) {
            x = holder.x;
            y = holder.y;
        }
        if (state == State.LOOSE) pick(members);
        for (Member p : members) if (p.worker != null && p.alive) guide(p, document, now);
        work(members, now);
        if (state == State.LIVE && now >= endsAt) return win(attackers, "shipped");
        if (state != State.LIVE && now >= endsAt) return win(3 - attackers, "timeout");
        if (reason.equals("reverted")) return 3 - attackers;
        if (gone(members, 3 - attackers, now)) return win(attackers, "cleared");
        if (state != State.LIVE && gone(members, attackers, now)) return win(3 - attackers, "cleared");
        return 0;
    }

    private int win(int team, String why) {
        reason = why;
        changed = true;
        return team;
    }

    /** 그 팀에 다시 설 수 있는 사람이 하나도 없는가. */
    private static boolean gone(List<Member> members, int team, long now) {
        return members.stream().noneMatch(p -> p.team == team && !p.out && (p.alive || p.resume || !p.isAbsent()));
    }

    /** 공격팀 가운데 한 사람에게 맡긴다. 연습 상대보다 사람이 먼저다. */
    private void hand(List<Member> members) {
        List<Member> able = new ArrayList<>();
        for (Member p : members) if (p.alive && p.team == attackers) able.add(p);
        if (able.stream().anyMatch(p -> p.worker == null)) able.removeIf(p -> p.worker != null);
        if (!able.isEmpty()) take(able.get(random.nextInt(able.size())));
    }

    private void take(Member p) {
        holder = p;
        state = State.HELD;
        changed = true;
    }

    private void pick(List<Member> members) {
        for (Member p : members) {
            if (p.alive && p.team == attackers && Math.hypot(p.x - x, p.y - y) < Coin.REACH) {
                take(p);
                return;
            }
        }
    }

    /** 들고 있던 사람이 쓰러지거나 자리를 비우면 그 자리에 떨어진다. */
    void drop(Member p, Document document) {
        if (busy == p) stop();
        if (state != State.HELD || holder != p) return;
        double[] spot = document.fits(p.x, p.y) ? null : document.nearest(p.x, p.y);
        x = spot == null ? p.x : spot[0];
        y = spot == null ? p.y : spot[1];
        holder = null;
        state = State.LOOSE;
        changed = true;
    }

    private void stop() {
        busy = null;
        changed = true;
    }

    /** 멈춰 서서 키를 누르고 있어야 한다. 움직이거나 쏘거나 떼면 처음부터다. */
    private boolean able(Member p, long now) {
        if (!p.alive || !p.using || p.dx != 0 || p.dy != 0 || p.trigger || p.suspendedUntil > now) return false;
        if (p.team == attackers) return state == State.HELD && holder == p && siteAt(p.x, p.y) != null;
        return state == State.LIVE && Math.hypot(p.x - x, p.y - y) < REACH;
    }

    static Site siteAt(double x, double y) {
        for (Site each : Site.values()) if (each.holds(x, y)) return each;
        return null;
    }

    private void work(List<Member> members, long now) {
        if (busy != null && !able(busy, now)) stop();
        for (Member p : members) {
            if (busy != null || !able(p, now)) continue;
            busy = p;
            busyAt = now;
            changed = true;
        }
        if (busy == null || now - busyAt < need(busy)) return;
        if (busy.team == attackers) {
            site = siteAt(busy.x, busy.y);
            x = busy.x;
            y = busy.y;
            state = State.LIVE;
            holder = null;
            endsAt = now + FUSE_MILLIS;
        } else {
            reason = "reverted";
        }
        stop();
    }

    /** 연습 상대가 갈 곳을 정한다. 다 왔으면 키를 누른다. */
    private void guide(Member p, Document document, long now) {
        boolean attack = p.team == attackers;
        Site guarded = Site.values()[p.id / 2 % 2];
        if (state == State.LIVE || state == State.LOOSE && attack) {
            if (attack && state == State.LIVE) {
                if (p.errand == null || Math.hypot(p.errand[0] - x, p.errand[1] - y) > 70) p.errand = document.near(x, y, 60);
            } else p.errand = new double[] {x, y};
        } else {
            Site wanted = attack ? plan : guarded;
            if (p.errand == null || siteAt(p.errand[0], p.errand[1]) != wanted) p.errand = document.within(wanted);
        }
        p.using = attack ? state == State.HELD && holder == p && siteAt(p.x, p.y) != null
                : state == State.LIVE && Math.hypot(p.x - x, p.y - y) < REACH - 4;
    }

    /** 달라졌을 때만 새 소식을 준다. */
    Json news(List<Member> members, long now) {
        if (!changed) return null;
        changed = false;
        return describe(now);
    }

    Json describe(long now) {
        return Json.of("rollout").put("running", running).put("attackers", attackers).put("state", state.name()).put("holder", holder == null ? 0 : holder.id)
                .put("x", x).put("y", y).put("site", site == null ? "" : site.name()).put("left", (int) Math.max(0, endsAt - now)).put("fuse", FUSE_MILLIS).put("length", ROUND_MILLIS)
                .put("busy", busy == null ? 0 : busy.id).put("done", busy == null ? 0 : (int) (now - busyAt)).put("need", busy == null ? 1 : need(busy)).put("reason", reason);
    }

    static List<Json> sites() {
        List<Json> list = new ArrayList<>();
        for (Site each : Site.values()) list.add(each.describe());
        return list;
    }
}
