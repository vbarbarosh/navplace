// Where an arrow key goes from a link: the index of the link on that side of `index`, or `index` itself
// when there is none. `elements` are the links on the page, `start` is the one where the run of ↑ and ↓,
// or of ← and →, began.
//
// - ← and → go to what stands beside the current link, ↑ and ↓ to the next row, however short it is, to
//   the link there nearest to the column of `start`. A short row on the way does not lose the column, as
//   a short line does not in a text, and ↑ after ↓ comes back. ← and → keep the row of `start` so too.
// - A section or a column is one thing to the links outside it: from the end of a column ↓ goes to what
//   begins below it, or nowhere, and not to a link half-way down the longer column beside it.
// - A link straight ahead is not passed by for one that comes later: sections may share a row.
function index_from_arrow(key, elements, index, start)
{
    const is_sideways = (key === 'ArrowLeft') || (key === 'ArrowRight');
    const is_back = (key === 'ArrowLeft') || (key === 'ArrowUp');
    const places = elements.map(place_from_element);
    const current = places[index];

    // The line the run keeps to: the middle of the link it began at
    const line = (places[start].begin + places[start].end)/2;

    const straight = places.filter(v => is_ahead(v) && (distance_from_place(v) === 0));
    const found = straight.concat(place_from_parts() ?? []);
    return found.length ? nearest_of(found).index : index;

    // The box of an element as the key meets it: `near` is the edge it comes to first and `far` the one
    // behind, both growing the way the key goes; `begin` and `end` are the edges across
    function place_from_element(element, i) {
        const {left, right, top, bottom} = element.getBoundingClientRect();
        const [near, far] = is_sideways ? [left, right] : [top, bottom];
        const [begin, end] = is_sideways ? [top, bottom] : [left, right];
        const edges = is_back ? {near: -far, far: -near, begin, end} : {near, far, begin, end};
        return {index: i, element, ...edges};
    }

    // The parts of the page around the current link, from the smallest: the first that has a thing on
    // the side of the key has the link, in that thing
    function place_from_parts() {
        for (let inner = current.element; inner.parentElement; inner = inner.parentElement) {
            const things = things_from_part(inner.parentElement, places).filter(v => v.element !== inner);
            const ahead = things.filter(v => is_ahead(v) && (is_beside(v) || !is_sideways));
            if (ahead.length) {
                return place_from_thing(nearest_of(ahead));
            }
        }
        return null;
    }

    // From thing to thing inside one, down to a single link
    function place_from_thing(thing) {
        let inner = thing;
        while (inner.places.length > 1) {
            const things = things_from_part(inner.element, inner.places);
            const beside = things.filter(v => is_sideways && is_beside(v));
            inner = nearest_of(beside.length ? beside : things);
        }
        return inner.places[0];
    }

    // What a part of the page holds: each child of it with links inside is one thing, as big as the
    // box around those links
    function things_from_part(part, places) {
        const places_by_child = new Map();
        for (const place of places) {
            const child = child_from_element(part, place.element);
            if (child) {
                places_by_child.set(child, places_by_child.get(child) ?? []);
                places_by_child.get(child).push(place);
            }
        }
        return Array.from(places_by_child, v => thing_from_places(...v));
    }

    function thing_from_places(element, places) {
        return {
            element,
            places,
            near: Math.min(...places.map(v => v.near)),
            far: Math.max(...places.map(v => v.far)),
            begin: Math.min(...places.map(v => v.begin)),
            end: Math.max(...places.map(v => v.end)),
        };
    }

    // The child of `part` the element is in, or is; null for an element outside the part
    function child_from_element(part, element) {
        let out = element;
        while (out && (out.parentElement !== part)) {
            out = out.parentElement;
        }
        return out;
    }

    // Past the current link. Boxes may overlap a little, a tilted link or one the mark makes bigger, so
    // the middles decide
    function is_ahead(place) {
        return (place.near > middle_of(current)) && (middle_of(place) > current.far);
    }

    // Across the way from the current link to the line
    function is_beside(place) {
        return (place.begin < Math.max(current.end, line) - 1) && (place.end > Math.min(current.begin, line) + 1);
    }

    // The next row is the place that ends first and what stands beside it, a quarter of the smaller one
    // at least. In it the nearest to the line, the earlier of two as near: a pixel between them is the
    // browser's rounding
    function nearest_of(places) {
        const first = places.reduce((a, v) => (v.far < a.far) ? v : a);
        const row = places.filter(v => Math.min(v.far, first.far) - Math.max(v.near, first.near) > Math.min(v.far - v.near, first.far - first.near)/4);
        return row.reduce((a, v) => (distance_from_place(v) < distance_from_place(a) - 1) ? v : a);
    }

    function distance_from_place(place) {
        return Math.max(place.begin - line, line - place.end, 0);
    }

    function middle_of(place) {
        return (place.near + place.far)/2;
    }
}

if (typeof module !== 'undefined') {
    module.exports = index_from_arrow;
}
