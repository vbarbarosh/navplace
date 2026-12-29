#!/usr/bin/env mocha

const assert = require('assert');
const index_from_arrow = require('./index_from_arrow');

// Two covers over a row of three, centred under them
const COVERS = `
AAAAAAA BBBBBBB
AAAAAAA BBBBBBB

  CCC DDD EEE
`;

// The first two rows tall, with four beside it and a last row that is not full
const WALL = `
AAAAAAA BBB CCC
AAAAAAA BBB CCC
AAAAAAA
AAAAAAA DDD EEE
AAAAAAA DDD EEE

FFF GGG
`;

// Three sections, the one in the middle of two links
const SECTIONS = `
A B C D E

F G

H I J K L
`;

// Three columns, the first the longest, and one more under the first two; the links of a column are
// lower or higher than those beside them
const COLUMNS = `
AAA EEE HHH
BBB EEE HHH
BBB FFF III
CCC GGG
DDD
DDD

JJJ
KKK
`;

// A column of links beside a page of two sections
const SIDE = `
      EEE FFF GGG
      HHH

      III JJJ KKK
AAAA  III JJJ KKK
BBBB
CCCC  LLL MMM
CCCC  LLL MMM
`;

describe('index_from_arrow', function () {
    it('goes to the link on the side of the key, and stays where there is none', function () {
        assert.strictEqual(walk(COVERS, 'B', '←'), 'A');
        assert.strictEqual(walk(COVERS, 'B', '↓'), 'E');
        assert.strictEqual(walk(COVERS, 'E', '↓→'), 'EE');
        assert.strictEqual(walk(COVERS, 'E', '←←←'), 'DCC');
        assert.strictEqual(walk(COVERS, 'A', '←↑→→'), 'AABB');
        assert.strictEqual(walk(COVERS, 'A', '↓↑'), 'CA');
    });

    it('takes the first of two links as near as each other', function () {
        assert.strictEqual(walk(COVERS, 'D', '↑'), 'A');
        assert.strictEqual(walk(WALL, 'A', '→'), 'B');
    });

    it('goes back to where it came from', function () {
        assert.strictEqual(walk(COVERS, 'D', '↑↓'), 'AD');
        assert.strictEqual(walk(WALL, 'D', '←→'), 'AD');
        assert.strictEqual(walk(WALL, 'E', '←←→→'), 'DADE');
        assert.strictEqual(walk(SECTIONS, 'E', '↓↑'), 'GE');
    });

    it('passes by a link two rows tall, and does not take the one beside it for the next row', function () {
        assert.strictEqual(walk(WALL, 'B', '↓↓'), 'DG');
        assert.strictEqual(walk(WALL, 'A', '↓↑'), 'FA');
        assert.strictEqual(walk(WALL, 'C', '↓↑'), 'EC');
        assert.strictEqual(walk(WALL, 'G', '↑'), 'A');
    });

    it('stops at every row, and keeps the column over a short one', function () {
        assert.strictEqual(walk(SECTIONS, 'E', '↓↓'), 'GL');
        assert.strictEqual(walk(SECTIONS, 'L', '↑↑'), 'GE');
        assert.strictEqual(walk(SECTIONS, 'A', '↓↓'), 'FH');

        // A step aside in the short row takes its column
        assert.strictEqual(walk(SECTIONS, 'E', '↓←↓'), 'GFH');
    });

    it('goes down a column, and from its end not into the middle of the one beside it', function () {
        const parts = ['ABCD', 'EFG', 'HI', 'JK'];
        assert.strictEqual(walk(COLUMNS, 'E', '↓↓', parts), 'FG');
        assert.strictEqual(walk(COLUMNS, 'H', '↓', parts), 'I');
        assert.strictEqual(walk(COLUMNS, 'A', '↓↓↓↓↓↓', parts), 'BCDJKK');
        assert.strictEqual(walk(COLUMNS, 'K', '↑↑↑↑↑↑', parts), 'JDCBAA');

        // Under the second and the third there is only the one that begins below them all
        assert.strictEqual(walk(COLUMNS, 'G', '↓↑', parts), 'JG');
        assert.strictEqual(walk(COLUMNS, 'I', '↓↓↑↑↑', parts), 'JKJIH');
        assert.strictEqual(walk(COLUMNS, 'A', '→→→', parts), 'EHH');
        assert.strictEqual(walk(COLUMNS, 'I', '←←', parts), 'FB');
    });

    it('goes nowhere from the end of a column with nothing below, though the one beside it is longer', function () {
        const text = COLUMNS.split('\n\n')[0];
        const parts = ['ABCD', 'EFG', 'HI'];
        assert.strictEqual(walk(text, 'I', '↓', parts), 'I');
        assert.strictEqual(walk(text, 'G', '↓', parts), 'G');
    });

    it('goes from a column beside the page to what is nearest there, and back', function () {
        const parts = ['ABC', ['EFGH', 'IJKLM']];
        assert.strictEqual(walk(SIDE, 'A', '→←', parts), 'IA');
        assert.strictEqual(walk(SIDE, 'B', '→←', parts), 'IB');
        assert.strictEqual(walk(SIDE, 'C', '→→←←', parts), 'LMLC');
        assert.strictEqual(walk(SIDE, 'A', '↑', parts), 'A');
        assert.strictEqual(walk(SIDE, 'C', '↓', parts), 'C');
        assert.strictEqual(walk(SIDE, 'E', '←', parts), 'E');

        // The page itself goes row by row, section by section
        assert.strictEqual(walk(SIDE, 'G', '↓↓↓↑↑↑', parts), 'HKMKHG');
    });

    it('takes a link of another section straight ahead in the same row, or before the row', function () {
        const text = `
        A B C D
        E F G H
        I J
        `;

        // The second section begins in the middle of a row, right after the first
        assert.strictEqual(walk(text, 'D', '↓', ['ABCDE', 'FGHIJ']), 'H');
        assert.strictEqual(walk(text, 'F', '↑', ['ABCDE', 'FGHIJ']), 'B');
        assert.strictEqual(walk(text, 'E', '→', ['ABCDE', 'FGHIJ']), 'F');

        // A section goes on at the top of the next column
        assert.strictEqual(walk('A C\nB D\nX Y', 'D', '↓', ['AX', 'BCD', 'Y']), 'Y');
    });

    it('takes a tilted link for one of its row', function () {
        const boxes = [box(0, 0, 100, 100), box(97, -4, 200, 104), box(196, 3, 300, 97), box(0, 101, 100, 200)];
        assert.strictEqual(index_from_arrow('ArrowRight', page_from_boxes(boxes), 0, 0), 1);
        assert.strictEqual(index_from_arrow('ArrowRight', page_from_boxes(boxes), 1, 0), 2);
        assert.strictEqual(index_from_arrow('ArrowLeft', page_from_boxes(boxes), 2, 2), 1);
        assert.strictEqual(index_from_arrow('ArrowDown', page_from_boxes(boxes), 1, 1), 3);
        assert.strictEqual(index_from_arrow('ArrowUp', page_from_boxes(boxes), 3, 3), 0);
    });
});

// The links the keys go to one after another from the link `name`, as the runtime presses them:
// a key of the other pair begins a new run. `parts` are the parts of the page, by the letters in
// each; an array is a part made of parts. Without them all the links are in one
function walk(text, name, keys, parts = [])
{
    const names = Array.from(new Set(text.replace(/\s/g, ''))).sort();
    const elements = page_from_boxes(names.map(v => box_from_text(text, v)));
    parts_set(parts, elements[0].parentElement);
    const key_by_sign = {'←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown'};
    const visited = [];

    let index = names.indexOf(name);
    let start = index;
    let last_pair = null;

    for (const sign of keys) {
        const pair = '←→'.includes(sign) ? '←→' : '↑↓';
        if (pair !== last_pair) {
            start = index;
        }
        last_pair = pair;
        index = index_from_arrow(key_by_sign[sign], elements, index, start);
        visited.push(names[index]);
    }
    return visited.join('');

    function parts_set(parts, parent) {
        for (const part of parts) {
            const element = {parentElement: parent};
            if (Array.isArray(part)) {
                parts_set(part, element);
                continue;
            }
            for (const v of part) {
                elements[names.indexOf(v)].parentElement = element;
            }
        }
    }
}

// The place of a letter's rectangle in a drawing: a character is 10 wide and 20 tall
function box_from_text(text, name)
{
    const cells = text.split('\n').flatMap((v, y) => Array.from(v).flatMap((vv, x) => (vv === name) ? [{x, y}] : []));
    const xs = cells.map(v => v.x);
    const ys = cells.map(v => v.y);
    return box(Math.min(...xs)*10, Math.min(...ys)*20, Math.max(...xs)*10 + 10, Math.max(...ys)*20 + 20);
}

function box(left, top, right, bottom)
{
    return {left, top, right, bottom};
}

// Stands for a page's elements: a box and the part of the page each is in
function page_from_boxes(boxes)
{
    const page = {parentElement: null};
    return boxes.map(v => ({parentElement: page, getBoundingClientRect: () => v}));
}
