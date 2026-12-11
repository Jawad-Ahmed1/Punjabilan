"""PunjabiLang Lexical Analyzer (Python implementation)."""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Dict, List, Optional, Tuple


RESERVED_WORDS = {
    "je", "nahin_ta_je", "nahin_ta", "chuno", "surat", "hor",
    "jadon_tak", "har", "vich", "ton", "tak", "karo", "roko",
    "agla", "kamm", "vapasi", "chhapo", "pucho", "sach", "jhooth",
    "ate", "jan", "na", "ank", "dasham", "likhat", "akhar",
    "sach_jhooth", "chal", "shuru", "khatam", "mukya",
}

DATA_TYPES = {"ank", "dasham", "likhat", "akhar", "sach_jhooth"}
MULTI_CHAR_OPERATORS = (">=", "<=", "==", "!=")
SINGLE_CHAR_OPERATORS = {"+", "-", "*", "/", "%", ">", "<", "="}
DELIMITERS = {"(", ")", "[", "]", "{", "}", ",", ":", '"', "'"}

NO_TERMINATOR_KEYWORDS = {
    "shuru", "khatam", "je", "nahin_ta_je", "nahin_ta",
    "chuno", "surat", "hor", "jadon_tak", "har", "kamm",
}


@dataclass
class Token:
    lexeme: str
    type: str
    line: int
    column: int


@dataclass
class LexicalError:
    severity: str
    message: str
    line: int
    column: int
    fix: str


@dataclass
class SymbolEntry:
    name: str
    type: str
    scope: str
    line_declared: int
    value: str


def _levenshtein(a: str, b: str) -> int:
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            dp[i][j] = min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost,
            )
    return dp[m][n]


def _find_closest_keyword(word: str) -> Optional[str]:
    best_word: Optional[str] = None
    best_dist = float("inf")
    for kw in sorted(RESERVED_WORDS):
        dist = _levenshtein(word, kw)
        max_allowed = 1 if len(kw) <= 4 else 2
        if dist <= max_allowed and dist < best_dist:
            best_dist = dist
            best_word = kw
    return best_word


def tokenize(source: str) -> Dict[str, object]:
    """Tokenize PunjabiLang source code and return tokens, errors, and symbol_table."""
    tokens: List[Token] = []
    errors: List[LexicalError] = []
    lines = source.splitlines()

    # Pass 1: Tokenize line by line
    for line_idx, line in enumerate(lines):
        line_num = line_idx + 1
        col = 0
        length = len(line)

        while col < length:
            ch = line[col]
            if ch in (" ", "\t"):
                col += 1
                continue
            if ch == "#":
                break

            start_col = col + 1

            # String literal
            if ch == '"':
                end_col = col + 1
                closed = False
                while end_col < length:
                    if line[end_col] == "\\" and end_col + 1 < length:
                        end_col += 2
                        continue
                    if line[end_col] == '"':
                        closed = True
                        end_col += 1
                        break
                    end_col += 1

                lexeme = line[col:end_col]
                if not closed:
                    errors.append(
                        LexicalError(
                            severity="error",
                            message=f"Unterminated string literal: {lexeme}",
                            line=line_num,
                            column=start_col,
                            fix='Add a closing double quote (") at the end of the string literal.',
                        )
                    )
                else:
                    tokens.append(Token(lexeme=lexeme, type="STRING", line=line_num, column=start_col))
                col = end_col
                continue

            # Multi-character operators
            two_char = line[col : col + 2]
            if two_char in MULTI_CHAR_OPERATORS:
                tokens.append(Token(lexeme=two_char, type="OPERATOR", line=line_num, column=start_col))
                col += 2
                continue

            # Single-character operators
            if ch in SINGLE_CHAR_OPERATORS:
                tokens.append(Token(lexeme=ch, type="OPERATOR", line=line_num, column=start_col))
                col += 1
                continue

            # Delimiters
            if ch in DELIMITERS:
                tokens.append(Token(lexeme=ch, type="DELIMITER", line=line_num, column=start_col))
                col += 1
                continue

            # Numbers (int / float)
            if ch.isdigit():
                end_col = col
                has_dot = False
                while end_col < length:
                    c = line[end_col]
                    if c.isdigit():
                        end_col += 1
                    elif c == "." and not has_dot and end_col + 1 < length and line[end_col + 1].isdigit():
                        has_dot = True
                        end_col += 1
                    else:
                        break

                if end_col < length and (line[end_col].isalpha() or line[end_col] == "_"):
                    while end_col < length and (line[end_col].isalnum() or line[end_col] == "_"):
                        end_col += 1
                    bad_lexeme = line[col:end_col]
                    errors.append(
                        LexicalError(
                            severity="error",
                            message=f"Invalid numeric/identifier token '{bad_lexeme}'",
                            line=line_num,
                            column=start_col,
                            fix="Identifiers cannot start with a digit. Separate numbers and identifiers or rename the variable.",
                        )
                    )
                    col = end_col
                    continue

                tokens.append(Token(lexeme=line[col:end_col], type="NUMBER", line=line_num, column=start_col))
                col = end_col
                continue

            # Identifiers & Reserved Words (maximal munch)
            if ch.isalpha() or ch == "_":
                end_col = col + 1
                while end_col < length and (line[end_col].isalnum() or line[end_col] == "_"):
                    end_col += 1
                lexeme = line[col:end_col]
                if lexeme == "mukya":
                    tok_type = "TERMINATOR"
                elif lexeme in RESERVED_WORDS:
                    tok_type = "KEYWORD"
                else:
                    tok_type = "IDENTIFIER"
                tokens.append(Token(lexeme=lexeme, type=tok_type, line=line_num, column=start_col))
                col = end_col
                continue

            # Unknown character
            errors.append(
                LexicalError(
                    severity="error",
                    message=f"Invalid/unknown character '{ch}'",
                    line=line_num,
                    column=start_col,
                    fix=f"Remove '{ch}' or replace it with a valid PunjabiLang operator, delimiter, or identifier.",
                )
            )
            col += 1

    # Pass 2: Build Symbol Table
    symbol_table: List[SymbolEntry] = []
    declared_names = set()
    current_scope = "global"
    kamm_indent: Optional[int] = None

    tokens_by_line: Dict[int, List[Token]] = {}
    for tok in tokens:
        tokens_by_line.setdefault(tok.line, []).append(tok)

    for line_idx, raw_line in enumerate(lines):
        line_num = line_idx + 1
        line_tokens = tokens_by_line.get(line_num, [])
        if not line_tokens:
            continue

        first_tok = line_tokens[0]
        indent = len(raw_line) - len(raw_line.lstrip(" \t"))

        if current_scope == "local" and kamm_indent is not None and indent <= kamm_indent and first_tok.lexeme != "kamm":
            current_scope = "global"
            kamm_indent = None

        if first_tok.lexeme == "kamm" and len(line_tokens) >= 2 and line_tokens[1].type == "IDENTIFIER":
            fn_name = line_tokens[1].lexeme
            declared_names.add(fn_name)
            symbol_table.append(
                SymbolEntry(
                    name=fn_name,
                    type="kamm",
                    scope="global",
                    line_declared=line_num,
                    value="function",
                )
            )
            current_scope = "local"
            kamm_indent = indent

            i = 2
            while i < len(line_tokens) and line_tokens[i].lexeme != ")":
                t = line_tokens[i]
                if (
                    t.type == "KEYWORD"
                    and t.lexeme in DATA_TYPES
                    and i + 1 < len(line_tokens)
                    and line_tokens[i + 1].type == "IDENTIFIER"
                ):
                    param_name = line_tokens[i + 1].lexeme
                    declared_names.add(param_name)
                    symbol_table.append(
                        SymbolEntry(
                            name=param_name,
                            type=t.lexeme,
                            scope="local",
                            line_declared=line_num,
                            value="param",
                        )
                    )
                    i += 2
                else:
                    i += 1
            continue

        if first_tok.lexeme == "chal" or (first_tok.type == "KEYWORD" and first_tok.lexeme in DATA_TYPES):
            var_type = "auto"
            name_idx = 1
            if first_tok.lexeme in DATA_TYPES:
                var_type = first_tok.lexeme
                name_idx = 1
            elif len(line_tokens) > 1 and line_tokens[1].type == "KEYWORD" and line_tokens[1].lexeme in DATA_TYPES:
                var_type = line_tokens[1].lexeme
                name_idx = 2

            if len(line_tokens) > name_idx and line_tokens[name_idx].type == "IDENTIFIER":
                var_name = line_tokens[name_idx].lexeme
                declared_names.add(var_name)
                val_str = "—"
                eq_idx = next(
                    (idx for idx in range(name_idx + 1, len(line_tokens)) if line_tokens[idx].lexeme == "="),
                    -1,
                )
                if eq_idx != -1:
                    expr_parts = []
                    for tok in line_tokens[eq_idx + 1 :]:
                        if tok.type == "TERMINATOR":
                            break
                        expr_parts.append(tok.lexeme)
                    if expr_parts:
                        val_str = " ".join(expr_parts)

                symbol_table.append(
                    SymbolEntry(
                        name=var_name,
                        type=var_type,
                        scope=current_scope,
                        line_declared=line_num,
                        value=val_str,
                    )
                )

    # Pass 3: Statement-level warnings (missing 'mukya' & keyword typos)
    for line_num, line_tokens in tokens_by_line.items():
        first_tok = line_tokens[0]
        last_tok = line_tokens[-1]

        is_block_header = first_tok.lexeme in NO_TERMINATOR_KEYWORDS or last_tok.lexeme == ":"
        has_unterminated = any(e.line == line_num and e.message.startswith("Unterminated") for e in errors)
        if not is_block_header and not has_unterminated and last_tok.type != "TERMINATOR":
            errors.append(
                LexicalError(
                    severity="warning",
                    message="Missing 'mukya' terminator at end of statement",
                    line=line_num,
                    column=last_tok.column + len(last_tok.lexeme),
                    fix=f"Append 'mukya' to the end of line {line_num}.",
                )
            )

        for tok in line_tokens:
            if tok.type == "IDENTIFIER" and tok.lexeme not in declared_names:
                closest = _find_closest_keyword(tok.lexeme)
                if closest:
                    errors.append(
                        LexicalError(
                            severity="warning",
                            message=f"Unrecognized keyword '{tok.lexeme}'",
                            line=tok.line,
                            column=tok.column,
                            fix=f"Did you mean '{closest}'?",
                        )
                    )

    errors.sort(key=lambda e: (e.line, e.column))

    return {
        "tokens": [asdict(t) for t in tokens],
        "errors": [asdict(e) for e in errors],
        "symbol_table": [asdict(s) for s in symbol_table],
    }


if __name__ == "__main__":
    sample = """shuru

chal ank x = 10 mukya
chal ank y = 20 mukya
chal dasham result = 0.0 mukya

je (x > y):
    chhapo "x vadha hai" mukya
nahin_ta:
    chhapo "y vadha hai" mukya

jadon_tak (x != 0):
    x = x - 1 mukya

kamm jodo(ank a, ank b):
    vapasi a + b mukya

khatam
"""
    res = tokenize(sample)
    print(f"Tokens: {len(res['tokens'])}, Errors: {len(res['errors'])}, Symbols: {len(res['symbol_table'])}")
