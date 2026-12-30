const express = require('express');
const app = express();
const db = require('./db');

app.get('/orders/:id', (req, res) => {
  findMember(req.user, (err, member) => {
    if (err) return next(err);
    findOrder(member.id, (err, order) => {
      if (err) return next(err);
      loadItems(order, (err, items) => {
        if (err) return next(err);
        items.forEach((item) => {
          loadProduct(item.productId, (err, product) => {
            if (err) return next(err);
            checkStock(product, (err, stock) => {
              if (!stock.available) {
                return res.status(409).end();
              }
              applyCoupon(order, (err, price) => {
                pay(price, (err, receipt) => {
                  sendMail(receipt, () => {
                    res.json(receipt);
                  });
                });
              });
            });
          });
        });
      });
    });
  });
});

function retry(work, times, done) {
  work((err, value) => {
    if (!err) return done(null, value);
    if (times <= 0) return done(err);
    setTimeout(() => retry(work, times - 1, done), 200);
  });
}

const load = (id) => new Promise((ok, no) => {
  db.query('select * from orders', [id], (err, rows) => {
    if (err) no(err);
    else ok(rows[0]);
  });
});

load(1).then((order) => {
  return save(order);
}).then(() => {
  console.log('saved');
}).catch((err) => {
  console.error(err);
}).finally(() => {
  db.close();
});

window.addEventListener('load', () => {
  const list = document.querySelector('#list');
  fetch('/api/orders').then((r) => r.json()).then((data) => {
    data.items.map((item) => {
      const row = document.createElement('li');
      row.textContent = item.name;
      row.onclick = () => {
        open(item.id, () => {
          refresh(() => {
            hide();
          });
        });
      };
      list.append(row);
    });
  });
});

let timer = null;
const debounce = (fn, wait) => (...args) => {
  clearTimeout(timer);
  timer = setTimeout(() => fn(...args), wait);
};
export default app;
module.exports = { load, retry };
var self = this;
callback(null, result);
callback(err);
return cb();
next();
done();
resolve();
reject(err);
await sleep(100);
async (ctx, next) => {
process.nextTick(() => {
socket.on('message', (data) => {
queue.push(task, () => {
fs.readFile(path, 'utf8', (err, text) => {
$.ajax({ url: '/api', success: function (data) {
if (typeof cb === 'function') cb(null, rows);
cb(err);
ok(rows);
i += 1;
}, 100);
break;
} else {
return;
wait();
try {
tick();
end(1);
let i = 0;
flush();
cb(null);
run(id);
