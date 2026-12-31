from __future__ import annotations

import csv
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

log = logging.getLogger(__name__)
SAFETY_DAYS = 14
MAX_PER_BIN = 480
DEFAULT_ZONE = "A-01"


@dataclass(frozen=True)
class Bin:
    zone: str
    rack: int
    level: int
    limit: int = MAX_PER_BIN

    @property
    def label(self) -> str:
        return f"{self.zone}-{self.rack:02d}-{self.level}"


@dataclass
class Item:
    sku: str
    name: str
    unit: str = "EA"
    qty: int = 0
    lots: list[Lot] = field(default_factory=list)


@dataclass(order=True)
class Lot:
    expires: date
    code: str = field(compare=False)
    qty: int = field(compare=False)
    bin: Bin | None = field(default=None, compare=False)


class Inventory:
    def __init__(self, bins: list[Bin]) -> None:
        self.bins = {b.label: b for b in bins}
        self.items: dict[str, Item] = {}
        self.used = defaultdict(int)
        self.moves: list[tuple[str, str, int]] = []

    def receive(self, sku: str, lot: Lot) -> Bin:
        item = self.items.setdefault(sku, Item(sku, sku))
        spot = self.find_bin(lot.qty)
        if spot is None:
            raise NoRoom(sku, lot.qty)
        lot.bin = spot
        item.lots.append(lot)
        item.qty += lot.qty
        self.used[spot.label] += lot.qty
        self.moves.append(("IN", sku, lot.qty))
        return spot

    def find_bin(self, qty: int) -> Bin | None:
        for label, b in sorted(self.bins.items()):
            if b.limit - self.used[label] >= qty:
                return b
        return None

    def pick(self, sku: str, qty: int) -> list[Lot]:
        item = self.items[sku]
        if item.qty < qty:
            raise OutOfStock(sku, qty - item.qty)
        taken, left = [], qty
        for lot in sorted(item.lots):
            part = min(lot.qty, left)
            lot.qty -= part
            left -= part
            taken.append(lot)
            if left == 0:
                break
        item.lots = [l for l in item.lots if l.qty]
        item.qty -= qty
        self.moves.append(("OUT", sku, qty))
        return taken

    def expiring(self, today: date) -> list[Lot]:
        edge = today + timedelta(days=SAFETY_DAYS)
        found = []
        for item in self.items.values():
            for lot in item.lots:
                if lot.expires <= edge:
                    found.append(lot)
        return sorted(found)

    def transfer(self, lot: Lot, to: Bin) -> None:
        if lot.bin == to:
            return
        if lot.bin is not None:
            self.used[lot.bin.label] -= lot.qty
        self.used[to.label] += lot.qty
        lot.bin = to

    def count(self) -> dict[str, int]:
        return {sku: item.qty for sku, item in self.items.items()}


class OutOfStock(Exception):
    def __init__(self, sku: str, short: int) -> None:
        super().__init__(f"{sku} is short by {short}")
        self.sku = sku
        self.short = short


class NoRoom(Exception):
    pass


def load(path: Path) -> Inventory:
    with path.open(newline="") as f:
        rows = list(csv.DictReader(f))
    zones = {row["zone"] for row in rows}
    bins = [Bin(z, r, l) for z in zones for r in range(8) for l in range(4)]
    stock = Inventory(bins)
    for row in rows:
        lot = Lot(date.fromisoformat(row["expires"]), row["lot"], int(row["qty"]))
        stock.receive(row["sku"], lot)
    log.info("loaded %d rows from %s", len(rows), path.name)
    return stock


def report(stock: Inventory, today: date) -> str:
    lines = [f"{sku:<12}{qty:>6}" for sku, qty in sorted(stock.count().items())]
    late = stock.expiring(today)
    if late:
        lines.append(f"expiring within {SAFETY_DAYS} days: {len(late)}")
        lines.extend(f"  {lot.code} {lot.expires:%Y-%m-%d} x{lot.qty}" for lot in late)
    return "\n".join(lines)


def reorder(stock: Inventory, floor: dict[str, int]) -> dict[str, int]:
    need = {}
    for sku, least in floor.items():
        have = stock.count().get(sku, 0)
        if have < least:
            need[sku] = least - have
    return need


def merge(a: list[Lot], b: list[Lot]) -> list[Lot]:
    i = j = 0
    out = []
    while i < len(a) and j < len(b):
        x, y = a[i], b[j]
        if x <= y:
            out.append(x)
            i += 1
        else:
            out.append(y)
            j += 1
    out += a[i:]
    out += b[j:]
    return out


def audit(stock: Inventory) -> int:
    seen = set()
    errors = 0
    for kind, sku, qty in stock.moves:
        if qty < 0:
            errors += 1
            continue
        seen.add(sku)
        if kind == "IN":
            total = qty
        elif total:
            total -= 1
    lost = len(stock.items) - len(seen)
    try:
        assert not lost
    except AssertionError:
        log.error("lost %d", lost)
        errors += lost
    finally:
        seen.clear()
    return errors


if __name__ == "__main__":
    stock = load(Path("data/stock.csv"))
    print(report(stock, date.today()))
    for sku, qty in reorder(stock, {"BX-100": 40, "BX-220": 25}).items():
        log.warning("reorder %s: %d", sku, qty)
