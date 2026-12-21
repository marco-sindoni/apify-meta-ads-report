/**
 * A light, string-aware view of an OpenUI Lang program for the repairs of spec 012 (research R6): string literals,
 * calls with their arguments, statements, and edits by position. Code is only ever matched outside string literals,
 * so text written by the model (which may hold scraped names) is never read as code.
 */

export interface StringLiteral {
    start: number;
    /** Position after the closing quote. */
    end: number;
    value: string;
    /** Index in `calls` of the innermost call around it, -1 at statement level. */
    call: number;
    /** Argument position in that call. */
    arg: number;
    /** True when the string sits directly in an array (e.g. a list of labels). */
    inArray: boolean;
}

export interface Call {
    name: string;
    /** Position of the callee name. */
    start: number;
    /** Position after the closing parenthesis; -1 if never closed. */
    end: number;
    /** Positions of the argument separators and the parentheses: args[i] spans from bounds[i] + 1 to bounds[i + 1]. */
    bounds: number[];
    parent: number;
    /** Argument position in the parent call. */
    arg: number;
    /** True when the call sits directly in an array. */
    inArray: boolean;
    /** Index of the statement it belongs to. */
    statement: number;
}

export interface Statement {
    id: string;
    start: number;
    /** Position of the newline that ends it, or the program length. */
    end: number;
    /** Position after `=`. */
    rhs: number;
}

export interface ProgramView {
    strings: StringLiteral[];
    calls: Call[];
    statements: Statement[];
    /** Code outside string literals, same length as the program, strings blanked with spaces. */
    code: string;
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT = /[A-Za-z0-9_$]/;

/** Parses positions only: no evaluation, no validation (the validator stays the only judge). */
export function viewProgram(program: string): ProgramView {
    const strings: StringLiteral[] = [];
    const calls: Call[] = [];
    const statements: Statement[] = [];
    let code = '';
    type Frame = { kind: '(' | '[' | '{'; call: number; arg: number };
    const stack: Frame[] = [];
    let statementStart = 0;

    const top = () => stack[stack.length - 1];
    const enclosingCall = (): { call: number; arg: number; inArray: boolean } => {
        const frame = top();
        if (!frame) return { call: -1, arg: 0, inArray: false };
        const owner = [...stack].reverse().find((f) => f.kind === '(');
        return { call: owner?.call ?? -1, arg: owner?.arg ?? 0, inArray: frame.kind === '[' };
    };
    const closeStatement = (end: number) => {
        const text = program.slice(statementStart, end);
        const match = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=/.exec(text);
        if (match) {
            const rhs = statementStart + match[0].length;
            statements.push({ id: match[1]!, start: statementStart + text.indexOf(match[1]!), end, rhs });
        }
    };

    let i = 0;
    while (i < program.length) {
        const ch = program[i]!;
        if (ch === '"') {
            let j = i + 1;
            let value = '';
            while (j < program.length && program[j] !== '"') {
                if (program[j] === '\\' && j + 1 < program.length) {
                    const next = program[j + 1]!;
                    value += next === 'n' ? '\n' : next === 't' ? '\t' : next;
                    j += 2;
                } else value += program[j++];
            }
            const end = Math.min(j + 1, program.length);
            strings.push({ start: i, end, value, ...enclosingCall() });
            code += ' '.repeat(end - i);
            i = end;
            continue;
        }
        if (ch === '\n' && stack.length === 0) {
            closeStatement(i);
            statementStart = i + 1;
            code += ch;
            i++;
            continue;
        }
        if (IDENT_START.test(ch) && (i === 0 || !IDENT.test(program[i - 1]!))) {
            let j = i;
            while (j < program.length && IDENT.test(program[j]!)) j++;
            const name = program.slice(i, j);
            let k = j;
            while (k < program.length && (program[k] === ' ' || program[k] === '\t')) k++;
            const isCall = program[k] === '(' && (i === 0 || program[i - 1] !== '.');
            code += program.slice(i, k);
            if (isCall) {
                const { call: parent, arg, inArray } = enclosingCall();
                calls.push({
                    name,
                    start: i,
                    end: -1,
                    bounds: [k],
                    parent,
                    arg,
                    inArray,
                    statement: statements.length,
                });
                stack.push({ kind: '(', call: calls.length - 1, arg: 0 });
                code += '(';
                i = k + 1;
            } else i = k;
            continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') stack.push({ kind: ch, call: -1, arg: 0 });
        else if (ch === ')' || ch === ']' || ch === '}') {
            const frame = stack.pop();
            if (frame && frame.kind === '(' && frame.call >= 0) {
                calls[frame.call]!.bounds.push(i);
                calls[frame.call]!.end = i + 1;
            }
        } else if (ch === ',') {
            const frame = top();
            if (frame) {
                frame.arg++;
                if (frame.kind === '(' && frame.call >= 0) calls[frame.call]!.bounds.push(i);
            }
        }
        code += ch;
        i++;
    }
    closeStatement(program.length);
    return { strings, calls, statements, code };
}

/** Source text of argument `index` of a call, trimmed, or undefined. */
export function argText(program: string, call: Call, index: number): string | undefined {
    if (call.end < 0 || index + 1 >= call.bounds.length) return undefined;
    return program.slice(call.bounds[index]! + 1, call.bounds[index + 1]!).trim();
}

export interface Edit {
    start: number;
    end: number;
    text: string;
}

/** Applies non-overlapping edits; overlapping ones after the first are dropped. */
export function applyEdits(program: string, edits: readonly Edit[]): string {
    const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
    const kept: Edit[] = [];
    for (const e of sorted) {
        const last = kept[kept.length - 1];
        if (last && e.start < last.end) continue;
        kept.push(e);
    }
    let out = program;
    for (const e of kept.reverse()) out = out.slice(0, e.start) + e.text + out.slice(e.end);
    return out;
}

/** Edit that removes the span [start, end) from the array it sits in, with one neighboring comma. */
export function removeFromArray(program: string, start: number, end: number): Edit {
    let after = end;
    while (after < program.length && /\s/.test(program[after]!)) after++;
    if (program[after] === ',') {
        after++;
        while (after < program.length && program[after] === ' ') after++;
        return { start, end: after, text: '' };
    }
    let before = start;
    while (before > 0 && /\s/.test(program[before - 1]!)) before--;
    if (program[before - 1] === ',') return { start: before - 1, end, text: '' };
    return { start, end, text: '' };
}

/** JSON-like string literal of OpenUI Lang. */
export const quote = (text: string) => JSON.stringify(text);

/**
 * Edits that remove statement `id` and every reference to it, or undefined when a reference is not an element of an
 * array (it could not be removed without breaking the expression around it).
 */
export function dropStatement(program: string, view: ProgramView, id: string): Edit[] | undefined {
    const statement = view.statements.find((st) => st.id === id);
    if (!statement || id === 'root') return undefined;
    const edits: Edit[] = [{ start: statement.start, end: Math.min(statement.end + 1, program.length), text: '' }];
    const ref = new RegExp(`(?<![\\w$.])${id.replace(/\$/g, '\\$')}(?![\\w$(])`, 'g');
    for (const m of view.code.matchAll(ref)) {
        if (m.index === statement.start) continue;
        const after = view.code.slice(m.index + id.length).trimStart();
        if (after.startsWith('.')) return undefined; // a field read, not an element
        const before = view.code.slice(0, m.index).trimEnd();
        if (!before.endsWith('[') && !before.endsWith(',')) return undefined;
        edits.push(removeFromArray(program, m.index, m.index + id.length));
    }
    return edits;
}
