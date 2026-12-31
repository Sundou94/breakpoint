/** 직업을 고르는 창에 나오는 얼굴. 한 글자가 점 하나이고, 모두 이 프로젝트에서 새로 찍은 그림이다. */

const PAINT = {
  '#': '#6f86a8', '+': '#4b5c78', h: '#565b66', s: '#b5a69b', d: '#8a7c73', k: '#25272c', w: '#e8eaee',
  c: '#3d434f', C: '#586173', m: '#8d95a3', g: '#7fb0dc', r: '#8f6a66',
};

/** 순서는 CHASSIS와 같다: 외알 조준경을 쓴 단발의 저격수, 고글을 올려 쓴 연사수, 수염 난 폭파병. */
const PORTRAITS = [
  [
    '........#######.......',
    '......###########.....',
    '.....####+########....',
    '....###+##########+...',
    '...###+###+########+..',
    '...##+###+++#######+..',
    '..###+##+ssss+#####+..',
    '..##+##+sssssss+###+..',
    '..##+##ssssssssss##+..',
    '..##+#kkkkssskkmmm+...',
    '..##+#swkssssmkggm....',
    '..##+#ssdssssmkggm....',
    '..##+#sssssssdmmm.....',
    '..##+#ssssdsssss......',
    '..###+dssssssssd......',
    '..+##+.ssrrrssd.......',
    '...+##+.dssssd........',
    '....+#+C.dssd.C.......',
    '.....+CCcdssdcCC......',
    '....cCCCcddddcCCCc....',
    '...cCCCCCcddcCCCCCc...',
    '..cCCcCCCCccCCCCcCCc..',
    '..cCCcCCCCmcCCCCcCCc..',
    '..cCCcCCCCmcCCCCcCCc..',
  ],
  [
    '......................',
    '......h..hh..h........',
    '.....hhhhhhhhhhh......',
    '....hhhhhhhhhhhhh.....',
    '....hhkmmmkkmmmkh.....',
    '....hhmggmmmggmmh.....',
    '....hhkmmmkkmmmkh.....',
    '....hsssssssssssh.....',
    '....hskkksssskkks.....',
    '...mssskwssskwsssm....',
    '...mmssssssssssssm....',
    '...m.sssssddssss......',
    '...m.sssssssssss......',
    '...m..ssskkkksss......',
    '...mm.dssssssss.......',
    '....mm.dssssdd........',
    '......mk.dssd.........',
    '.....CCc.dssd.cCC.....',
    '...CCCCCcddddcCCCCC...',
    '..CCCCCCCccccCCCCCCC..',
    '..CCmCmCmCCCCCCCcCCC..',
    '..CCmCmCmCCCCCCCcCCC..',
    '..CCkCkCkCCCCCCCcCCC..',
    '..CCCCCCCCCCCCCCcCCC..',
  ],
  [
    '......CCCCCCCCCC......',
    '....CCCCCCCCCCCCCC....',
    '...CCCcCCCCCCCCcCCC...',
    '...CCCcCCCCCCCCcCCC...',
    '...CCCCCCCCCCCCCCCC...',
    '..cccccccccccccccccc..',
    '...cssssssssssssssc...',
    '...ckkkkssssskkkksc...',
    '...csskwsssssskwssc...',
    '...cssssssddsssssss...',
    '...cssssssddssssssc...',
    '...chhssshhhhssshhc...',
    '...chhhhhhhhhhhhhhc...',
    '....hhhhhkkkkhhhhh....',
    '....hhhhhhhhhhhhhh....',
    '.....hhhhhhhhhhhh.....',
    '...cC.hhhhhhhhhh.Cc...',
    '.cCCCCCchhhhhhcCCCCCc.',
    'cCCCCCCCCchhcCCCCCCCCc',
    'CCCCkmkCCCccCCCkmkCCCC',
    'CCCkmmmkCCCCCCkmmmkCCC',
    'CCCkmmmkCCCCCCkmmmkCCC',
    'CCCCkkkCCCCCCCCkkkCCCC',
    'CCCCCCCCCCCCCCCCCCCCCC',
  ],
];

/** x, y는 왼쪽 위. 점 하나를 size만큼 키워 그린다. */
export function drawPortrait(ctx, index, x, y, size) {
  PORTRAITS[index].forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue;
      ctx.fillStyle = PAINT[row[i]];
      ctx.fillRect(x + i * size, y + j * size, size, size);
    }
  });
}
