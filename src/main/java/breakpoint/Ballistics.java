package breakpoint;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/** 포탄의 길을 서버에서 끝까지 계산한다. 그래서 모두가 같은 결과를 본다. */
final class Ballistics {

    static final double GRAVITY = 0.0488;
    static final double MAX_SPEED = 6.7;
    static final int MUZZLE = 15;
    private static final int MAX_TICKS = 900;
    private static final int BORE_DEPTH = 30;

    static final class Shell {
        final Weapon weapon;
        final int born;
        double x, y, vx, vy;
        int bore = -1;
        boolean split;
        boolean done;
        final List<Double> path = new ArrayList<>();

        Shell(Weapon weapon, int born, double x, double y, double vx, double vy) {
            this.weapon = weapon;
            this.born = born;
            this.x = x;
            this.y = y;
            this.vx = vx;
            this.vy = vy;
            mark();
        }

        void mark() {
            path.add(x);
            path.add(y);
        }
    }

    static final class Shot {
        final List<Shell> shells = new ArrayList<>();
        final List<Json> events = new ArrayList<>();
        int lastTick;
    }

    private final Terrain terrain;
    private final Collection<Player> players;
    private final Weather weather;

    Ballistics(Terrain terrain, Collection<Player> players, Weather weather) {
        this.terrain = terrain;
        this.players = players;
        this.weather = weather;
    }

    static Shell launch(Player p, Weapon weapon, double angle, double power) {
        double rad = Math.toRadians(angle), speed = MAX_SPEED * power / 100;
        double dx = Math.cos(rad) * p.facing, dy = -Math.sin(rad);
        return new Shell(weapon, 0, p.pivotX() + dx * MUZZLE, p.pivotY() + dy * MUZZLE, dx * speed, dy * speed);
    }

    /** 실제 발사: 땅을 파고 피해를 준다. */
    Shot fire(Player shooter) {
        Shot shot = new Shot();
        shot.shells.add(launch(shooter, shooter.weapon, shooter.angle, shooter.power));
        for (int tick = 1; tick < MAX_TICKS; tick++) {
            boolean flying = false;
            for (Shell shell : new ArrayList<>(shot.shells)) {
                if (shell.done) continue;
                step(shot, shell, shooter, tick);
                flying |= !shell.done;
                shot.lastTick = tick;
            }
            if (!flying) break;
        }
        return shot;
    }

    private void step(Shot shot, Shell shell, Player shooter, int tick) {
        if (shell.bore >= 0) {
            bore(shot, shell, shooter, tick);
        } else {
            fly(shell, shooter, tick);
            if (shell.weapon == Weapon.FORK && !shell.split && shell.vy >= 0) fork(shot, shell, tick);
            if (advance(shell, shooter, tick)) {
                if (shell.weapon == Weapon.DRILL && terrain.solid((int) shell.x, (int) shell.y)) shell.bore = BORE_DEPTH;
                else explode(shot, shell, shooter, tick);
            }
        }
        if ((tick - shell.born) % 2 == 0 || shell.done) shell.mark();
    }

    private void fly(Shell shell, Player shooter, int tick) {
        shell.vy += GRAVITY;
        if (!shooter.calm) weather.push(shell, shooter.chassis.drift, tick);
    }

    /** 한 틱을 잘게 나눠 움직인다. 무언가에 닿으면 true. */
    private boolean advance(Shell shell, Player shooter, int tick) {
        int parts = Math.max(1, (int) Math.ceil(Math.hypot(shell.vx, shell.vy) / 1.5));
        for (int i = 0; i < parts; i++) {
            shell.x += shell.vx / parts;
            shell.y += shell.vy / parts;
            if (shell.y > Terrain.H + 30 || shell.x < -160 || shell.x > Terrain.W + 160) {
                shell.done = true;
                return false;
            }
            if (terrain.solid((int) shell.x, (int) shell.y)) return true;
            for (Player p : players) {
                if (!p.playing || !p.alive || (p == shooter && tick < 14)) continue;
                if (Math.hypot(p.centerX() - shell.x, p.centerY() - shell.y) < 9) return true;
            }
        }
        return false;
    }

    private void fork(Shot shot, Shell shell, int tick) {
        shell.split = true;
        for (int side = -1; side <= 1; side += 2) {
            Shell child = new Shell(Weapon.FORK, tick, shell.x, shell.y, shell.vx + side * .62, shell.vy - .1);
            child.split = true;
            shot.shells.add(child);
        }
        shot.events.add(Json.of("fork").put("tick", tick).put("x", shell.x).put("y", shell.y));
    }

    private void bore(Shot shot, Shell shell, Player shooter, int tick) {
        double speed = Math.max(.01, Math.hypot(shell.vx, shell.vy));
        shell.x += shell.vx / speed;
        shell.y += shell.vy / speed;
        shell.bore--;
        if (shell.bore % 3 == 0) {
            terrain.carve((int) shell.x, (int) shell.y, 5);
            shot.events.add(Json.of("bore").put("tick", tick)
                    .put("x", (int) shell.x).put("y", (int) shell.y).put("r", 5));
        }
        if (shell.bore < 0 || shell.y > Terrain.H) explode(shot, shell, shooter, tick);
    }

    private void explode(Shot shot, Shell shell, Player shooter, int tick) {
        shell.done = true;
        int cx = (int) shell.x, cy = (int) shell.y, r = weather.radius(shell.weapon);
        List<Json> hits = new ArrayList<>(), falls = new ArrayList<>();
        for (Player p : players) {
            if (!p.playing || !p.alive) continue;
            double distance = Math.hypot(p.centerX() - cx, p.centerY() - cy), reach = r + 9;
            if (distance > reach) continue;
            int damage = (int) Math.round(shell.weapon.damage * shooter.chassis.force * (1 - Math.max(0, distance - 7) / reach * .75));
            boolean blocked = p.shield;
            if (blocked) damage = (int) Math.round(damage * Item.LEAK);
            p.shield = false;
            damage = Math.min(damage, p.hp);
            hurt(p, shooter, damage);
            hits.add(new Json().put("id", p.id).put("damage", damage).put("hp", p.hp).put("blocked", blocked));
        }
        terrain.carve(cx, cy, r);
        for (Player p : players) {
            if (!p.playing || !p.alive) continue;
            int floor = terrain.footing((int) p.x, (int) p.y - 2);
            if (floor <= p.y) continue;
            p.y = floor;
            p.tilt = floor > Terrain.H ? 0 : terrain.tilt((int) p.x, floor);
            if (floor > Terrain.H) hurt(p, shooter, p.hp);
            falls.add(new Json().put("id", p.id).put("y", p.y).put("tilt", p.tilt).put("hp", p.hp));
        }
        shot.events.add(Json.of("boom").put("tick", tick).put("x", cx).put("y", cy).put("r", r)
                .put("weapon", shell.weapon.ordinal()).put("hits", hits).put("falls", falls));
    }

    private static void hurt(Player p, Player shooter, int damage) {
        p.hp -= damage;
        if (p != shooter) shooter.dealt += damage;
        if (p.hp <= 0) {
            p.alive = false;
            if (p != shooter) shooter.kills++;
        }
    }

    /** 땅을 건드리지 않는 모의 발사. 봇이 조준할 때만 쓴다. */
    double miss(Player shooter, Player target, double angle, double power) {
        Shell shell = launch(shooter, Weapon.MAIN, angle, power);
        for (int tick = 1; tick < MAX_TICKS && !shell.done; tick++) {
            fly(shell, shooter, tick);
            if (advance(shell, shooter, tick)) break;
        }
        return Math.hypot(target.centerX() - shell.x, target.centerY() - shell.y);
    }
}
