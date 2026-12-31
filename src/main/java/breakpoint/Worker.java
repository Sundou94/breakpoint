package breakpoint;

import java.util.List;
import java.util.Random;

/** 불렀을 때만 들어와 대신 움직이는 워커. 일부러 조금 늦고 조금 틀리게 한다. */
final class Worker {

    private static final int SIGHT = 190;

    private final Random random = new Random();
    private int[] steps;
    private long planAt, seenAt, turnAt, throwAt;
    private double error;
    private int side = 1;

    /** 다시 시작하면 하던 생각을 버린다. */
    void forget() {
        steps = null;
        planAt = seenAt = 0;
        throwAt = System.currentTimeMillis() + 3_000;
    }

    /** 한 틱만큼 생각한다. 수류탄을 던질 때면 true. */
    boolean step(Member self, List<Member> members, List<Coin> coins, Document document, long now) {
        Member other = nearest(self, members);
        double gap = other == null ? 0 : Math.hypot(other.x - self.x, other.y - self.y);
        boolean sees = other != null && gap < SIGHT && document.open(self.x, self.y, other.x, other.y);
        if (now >= turnAt) {
            turnAt = now + 500 + random.nextInt(900);
            side = random.nextInt(3) - 1;
            error = random.nextGaussian() * 6;
        }
        self.trigger = false;
        // 하던 일을 마칠 때까지는 바로 앞에 온 상대만 상대한다.
        if (sees && self.using && gap > 70) sees = false;
        if (sees) {
            if (seenAt == 0) seenAt = now;
            turn(self, Math.toDegrees(Math.atan2(other.y - self.y, other.x - self.x)) + error, 9);
            self.runner = gap > 80 && self.rounds[1] > 0 ? Runner.POINTER : Runner.STREAM;
            self.trigger = now - seenAt > 550 && (now / 700) % 3 != 0;
            self.dx = side;
            self.dy = random.nextInt(12) == 0 ? -self.dy : self.dy;
            return false;
        }
        seenAt = 0;
        follow(self, other, coins, document, now);
        if (self.using) {
            self.dx = self.dy = 0;
            return false;
        }
        if (other == null || gap > 100 || now < throwAt || self.rounds[2] == 0) return false;
        throwAt = now + 5_000 + random.nextInt(5_000);
        self.angle = Math.toDegrees(Math.atan2(other.y - self.y, other.x - self.x)) + error;
        self.distance = (int) gap;
        return true;
    }

    /** 가까이 놓인 것이나 상대 쪽으로 미로를 따라간다. */
    private void follow(Member self, Member other, List<Coin> coins, Document document, long now) {
        int row = Document.rowOf(self.y), col = Document.colOf(self.x);
        if (steps == null || now >= planAt) {
            planAt = now + 700;
            int[] here = document.distances(row, col);
            int goal = -1, best = Integer.MAX_VALUE;
            for (Coin coin : coins) {
                int at = Document.rowOf(coin.y) * Document.COLS + Document.colOf(coin.x);
                if (here[at] >= 0 && here[at] < best) {
                    best = here[at];
                    goal = at;
                }
            }
            if (other != null) {
                int at = Document.rowOf(other.y) * Document.COLS + Document.colOf(other.x);
                if (here[at] >= 0 && here[at] < best && self.errand == null) goal = at;
            }
            // 할 일이 있으면 아주 가까이 놓인 것만 줍고 간다.
            if (self.errand != null && (best > 24 || self.using)) goal = Document.rowOf(self.errand[1]) * Document.COLS + Document.colOf(self.errand[0]);
            steps = goal < 0 ? null : document.distances(goal / Document.COLS, goal % Document.COLS);
        }
        self.dx = self.dy = 0;
        if (steps == null) return;
        int bestRow = row, bestCol = col, least = steps[row * Document.COLS + col] < 0 ? Integer.MAX_VALUE : steps[row * Document.COLS + col];
        for (int way = 0; way < 4; way++) {
            int r = row + (way == 0 ? -1 : way == 1 ? 1 : 0), c = col + (way == 2 ? -1 : way == 3 ? 1 : 0);
            if (r < 0 || c < 1 || r >= Document.ROWS || c >= Document.COLS) continue;
            int left = steps[r * Document.COLS + c];
            if (left < 0 || left >= least) continue;
            least = left;
            bestRow = r;
            bestCol = c;
        }
        // 다 왔으면 그 자리에 선다.
        if (self.errand != null && Math.hypot(self.errand[0] - self.x, self.errand[1] - self.y) < 3) return;
        double toX = bestCol * Document.CELL_W - self.x, toY = Document.middle(bestRow) - self.y;
        if (Math.abs(toX) > 1.2) self.dx = toX > 0 ? 1 : -1;
        if (Math.abs(toY) > 1.2 && (bestRow == row || self.dx == 0)) self.dy = toY > 0 ? 1 : -1;
        if (self.dx != 0 || self.dy != 0) turn(self, Math.toDegrees(Math.atan2(self.dy, self.dx)), 12);
    }

    private static void turn(Member self, double wanted, double most) {
        double gap = ((wanted - self.angle) % 360 + 540) % 360 - 180;
        self.angle += Math.max(-most, Math.min(most, gap));
        self.touched = true;
    }

    private static Member nearest(Member self, List<Member> members) {
        Member best = null;
        for (Member p : members) {
            if (self.sides(p) || !p.alive) continue;
            if (best == null || Math.hypot(p.x - self.x, p.y - self.y) < Math.hypot(best.x - self.x, best.y - self.y)) best = p;
        }
        return best;
    }
}
