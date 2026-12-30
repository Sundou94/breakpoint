package breakpoint;

import java.util.List;
import java.util.Random;

/** 연습 상대. 여러 각도를 머릿속으로 쏴 보고, 일부러 조금 틀리게 쏜다. */
final class Bot {

    private final Random random = new Random();
    private int wantedAngle;
    private int wantedPower;
    private long fireAt;

    void think(Player self, List<Player> players, Terrain terrain, Weather weather, long now) {
        Ballistics lab = new Ballistics(terrain, players, weather);
        double best = Double.MAX_VALUE;
        for (Player target : players) {
            if (target == self || !target.playing || !target.alive) continue;
            int facing = target.x >= self.x ? 1 : -1;
            int before = self.facing;
            self.facing = facing;
            for (int angle = 25; angle <= 82; angle += 3) {
                for (int power = 30; power <= 100; power += 3) {
                    double miss = lab.miss(self, target, angle, power);
                    if (miss < best) {
                        best = miss;
                        before = facing;
                        wantedAngle = angle;
                        wantedPower = power;
                    }
                }
            }
            self.facing = before;
        }
        wantedAngle = clamp(wantedAngle + (int) Math.round(random.nextGaussian() * 1.4), 5, 89);
        wantedPower = clamp(wantedPower + (int) Math.round(random.nextGaussian() * 2.2), 10, 100);
        int pick = random.nextInt(5);
        if (pick == 0 && self.ammo.get(Weapon.FORK) > 0) self.weapon = Weapon.FORK;
        else if (pick == 1 && self.ammo.get(Weapon.DRILL) > 0) self.weapon = Weapon.DRILL;
        else self.weapon = Weapon.MAIN;
        self.power = 0;
        fireAt = now + 2200 + random.nextInt(700);
    }

    /** 쓸 만한 아이템이 있으면 고른다. 없으면 null. */
    Item pickItem(Player self) {
        for (Item item : self.items) {
            if (self.spent.contains(item)) continue;
            boolean hurt = self.hp < self.chassis.hp * .55;
            if (item == Item.HOTSWAP || item == Item.MOVE ? hurt : random.nextInt(3) == 0) return item;
        }
        return null;
    }

    /** 사람처럼 포신을 천천히 돌리고 힘을 모은다. 쏠 때가 되면 true. */
    boolean aim(Player self, long now) {
        if (self.angle != wantedAngle) self.angle += Integer.signum(wantedAngle - self.angle);
        long left = fireAt - now;
        if (left < 1000) self.power = clamp((int) (wantedPower * (1 - left / 1000.0)), 0, wantedPower);
        return left <= 0 && self.angle == wantedAngle;
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
