/**
 * PunjabiLang Code Examples Library (28 Unique Validated Programs)
 * Preserves the 4 original samples and adds 24 new progressive examples
 * with aligned C++ equivalent comments (# ...), covering all PunjabiLang constructs,
 * Semantic Analysis, TAC, Backpatching, DAG Optimization, Loop Optimization, and Loop Unrolling.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiExamples = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EXAMPLES = [
    {
      id: 'basic',
      title: '1. Basic Program (Complete Overview)',
      category: 'Basic Programs',
      level: 'Beginner',
      concepts: ['shuru/khatam', 'ank/dasham', 'je/nahin_ta', 'jadon_tak', 'kamm'],
      description: 'Original starter program demonstrating variables, conditionals, while loop, and a function.',
      code: [
        'shuru                                   # int main() {',
        '',
        'ank x = 10 mukya                        #     int x = 10;',
        'ank y = 20 mukya                        #     int y = 20;',
        'dasham result = 0.0 mukya               #     float result = 0.0;',
        '',
        'je (x > y):                             #     if (x > y) {',
        '    chhapo "x vadha hai" mukya          #         cout << "x vadha hai\\n";',
        'nahin_ta:                               #     } else {',
        '    chhapo "y vadha hai" mukya          #         cout << "y vadha hai\\n";',
        '',
        'jadon_tak (x != 0):                     #     while (x != 0) {',
        '    x = x - 1 mukya                     #         x = x - 1;',
        '',
        'kamm jodo(ank a, ank b):                # int jodo(int a, int b) {',
        '    vapasi a + b mukya                  #     return a + b;',
        '',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'arithmetic',
      title: '2. Arithmetic Expression & Precedence',
      category: 'Arithmetic Expressions',
      level: 'Beginner',
      concepts: ['ank', 'dasham', 'Operator Precedence', 'chhapo'],
      description: 'Demonstrates arithmetic operator precedence (* before +) and float division.',
      code: [
        'shuru                                   # int main() {',
        'ank x = 10 + 20 * 2 mukya               #     int x = 10 + 20 * 2;',
        'dasham y = (x - 5) / 3 mukya            #     float y = (x - 5) / 3.0;',
        'chhapo y mukya                          #     cout << y << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'multi',
      title: '3. Multi-Statement Assignment',
      category: 'Basic Programs',
      level: 'Beginner',
      concepts: ['Declarations', 'Reassignment', 'chhapo'],
      description: 'Declares multiple variables, updates a variable, and prints the result.',
      code: [
        'shuru                                   # int main() {',
        'ank a = 5 mukya                         #     int a = 5;',
        'ank b = a + 3 * 4 mukya                 #     int b = a + 3 * 4;',
        'b = b - 1 mukya                         #     b = b - 1;',
        'chhapo b mukya                          #     cout << b << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'simple_expr',
      title: '4. Single Expression Statement',
      category: 'Arithmetic Expressions',
      level: 'Beginner',
      concepts: ['Single Statement', 'Parentheses', 'TAC'],
      description: 'Minimal single-statement PunjabiLang expression without shuru/khatam block.',
      code: 'ank result = (10 + 20) * 3 mukya        # int result = (10 + 20) * 3;'
    },
    {
      id: 'hello_output',
      title: '5. Basic Output Statements (chhapo)',
      category: 'Basic Programs',
      level: 'Beginner',
      concepts: ['chhapo', 'likhat', 'String Literals'],
      description: 'Prints welcome messages and string variables using chhapo.',
      code: [
        'shuru                                                  # int main() {',
        'likhat sandesh = "Sat Sri Akal, PunjabiLang!" mukya    #     string sandesh = "Sat Sri Akal, PunjabiLang!";',
        'chhapo sandesh mukya                                   #     cout << sandesh << endl;',
        'chhapo "Compiler Design Lab" mukya                     #     cout << "Compiler Design Lab" << endl;',
        'khatam                                                 # }'
      ].join('\n')
    },
    {
      id: 'data_types',
      title: '6. All Supported Data Types',
      category: 'Variables and Data Types',
      level: 'Beginner',
      concepts: ['ank', 'dasham', 'likhat', 'akhar', 'sach_jhooth'],
      description: 'Declares variables using all five PunjabiLang data types and prints them.',
      code: [
        'shuru                                   # int main() {',
        'ank umar = 21 mukya                     #     int umar = 21;',
        'dasham gpa = 3.85 mukya                 #     float gpa = 3.85;',
        'likhat naam = "Simran" mukya            #     string naam = "Simran";',
        "akhar grade = 'A' mukya                 #     char grade = 'A';",
        'sach_jhooth pass = sach mukya           #     bool pass = true;',
        'chhapo naam mukya                       #     cout << naam << endl;',
        'chhapo umar mukya                       #     cout << umar << endl;',
        'chhapo gpa mukya                        #     cout << gpa << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'mutable_input',
      title: '7. User Input & Calculation (pucho)',
      category: 'Variables and Data Types',
      level: 'Beginner',
      concepts: ['pucho', 'Assignment', 'Symbol Table'],
      description: 'Uses the pucho statement to read user input, compute a doubled value, and print it.',
      code: [
        'shuru                                   # int main() {',
        'ank keemat = 0 mukya                    #     int keemat = 0;',
        'pucho keemat mukya                      #     cin >> keemat;',
        'ank doguna = keemat * 2 mukya           #     int doguna = keemat * 2;',
        'chhapo doguna mukya                     #     cout << doguna << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'nested_expr',
      title: '8. Nested Arithmetic Expressions',
      category: 'Arithmetic Expressions',
      level: 'Intermediate',
      concepts: ['Nested Parentheses', 'Precedence', 'Temporary Variables'],
      description: 'Evaluates deeply nested arithmetic expressions to demonstrate temporary generation in TAC.',
      code: [
        'shuru                                                  # int main() {',
        'ank a = 8 mukya                                        #     int a = 8;',
        'ank b = 4 mukya                                        #     int b = 4;',
        'ank c = 3 mukya                                        #     int c = 3;',
        'ank d = 6 mukya                                        #     int d = 6;',
        'ank natija = ((a + b) * c - d / 2) + (a * c - b) mukya #     int natija = ((a + b) * c - d / 2) + (a * c - b);',
        'chhapo natija mukya                                    #     cout << natija << endl;',
        'khatam                                                 # }'
      ].join('\n')
    },
    {
      id: 'modulo_even_odd',
      title: '9. Modulo Operator & Even/Odd Check',
      category: 'Conditional Statements',
      level: 'Beginner',
      concepts: ['%', '==', 'je', 'nahin_ta'],
      description: 'Checks whether a number is even or odd using modulo (%) and je/nahin_ta.',
      code: [
        'shuru                                   # int main() {',
        'ank sankhya = 14 mukya                  #     int sankhya = 14;',
        'ank baki = sankhya % 2 mukya            #     int baki = sankhya % 2;',
        'je (baki == 0):                         #     if (baki == 0) {',
        '    chhapo "Jistha (Even)" mukya        #         cout << "Jistha (Even)" << endl;',
        'nahin_ta:                               #     } else {',
        '    chhapo "Taanq (Odd)" mukya          #         cout << "Taanq (Odd)" << endl;',
        'khatam                                  #     } }'
      ].join('\n')
    },
    {
      id: 'relational_ops',
      title: '10. Relational Operators Showcase',
      category: 'Conditional Statements',
      level: 'Beginner',
      concepts: ['>=', '<=', '!=', '==', 'je'],
      description: 'Demonstrates relational comparisons (>=, <=, !=) in conditional branching.',
      code: [
        'shuru                                        # int main() {',
        'ank p = 25 mukya                             #     int p = 25;',
        'ank q = 25 mukya                             #     int q = 25;',
        'je (p >= q):                                 #     if (p >= q) {',
        '    chhapo "p vadha ja barabar hai" mukya    #         cout << "p >= q" << endl;',
        'je (p <= q):                                 #     if (p <= q) {',
        '    chhapo "p chhota ja barabar hai" mukya   #         cout << "p <= q" << endl;',
        'je (p == q):                                 #     if (p == q) {',
        '    chhapo "dono barabar han" mukya          #         cout << "p == q" << endl;',
        'khatam                                       # }'
      ].join('\n')
    },
    {
      id: 'grade_elif',
      title: '11. Multi-Branch Grade Calculator (nahin_ta_je)',
      category: 'Conditional Statements',
      level: 'Intermediate',
      concepts: ['je', 'nahin_ta_je', 'nahin_ta', 'Backpatching'],
      description: 'Assigns a grade using chained je / nahin_ta_je / nahin_ta branches.',
      code: [
        'shuru                                   # int main() {',
        'ank number = 82 mukya                   #     int number = 82;',
        'je (number >= 90):                      #     if (number >= 90) {',
        '    chhapo "Grade A+" mukya             #         cout << "Grade A+" << endl;',
        'nahin_ta_je (number >= 80):             #     } else if (number >= 80) {',
        '    chhapo "Grade A" mukya              #         cout << "Grade A" << endl;',
        'nahin_ta_je (number >= 70):             #     } else if (number >= 70) {',
        '    chhapo "Grade B" mukya              #         cout << "Grade B" << endl;',
        'nahin_ta:                               #     } else {',
        '    chhapo "Grade C" mukya              #         cout << "Grade C" << endl;',
        'khatam                                  #     } }'
      ].join('\n')
    },
    {
      id: 'logical_ops',
      title: '12. Logical Operators (ate / jan)',
      category: 'Conditional Statements',
      level: 'Intermediate',
      concepts: ['ate (AND)', 'jan (OR)', 'Short-Circuit Backpatching'],
      description: 'Combines relational expressions using ate (AND) and jan (OR) for short-circuit backpatching.',
      code: [
        'shuru                                        # int main() {',
        'ank umar = 20 mukya                          #     int umar = 20;',
        'ank ank_list = 75 mukya                      #     int ank_list = 75;',
        'je (umar >= 18 ate ank_list >= 50):          #     if (umar >= 18 && ank_list >= 50) {',
        '    chhapo "Yogy (Eligible)" mukya           #         cout << "Yogy (Eligible)" << endl;',
        'nahin_ta:                                    #     } else {',
        '    chhapo "Ayogy (Not Eligible)" mukya      #         cout << "Ayogy (Not Eligible)" << endl;',
        'je (umar < 18 jan ank_list == 100):          #     if (umar < 18 || ank_list == 100) {',
        '    chhapo "Special Case" mukya              #         cout << "Special Case" << endl;',
        'khatam                                       # }'
      ].join('\n')
    },
    {
      id: 'nested_if',
      title: '13. Nested Conditional Statements',
      category: 'Conditional Statements',
      level: 'Intermediate',
      concepts: ['Nested je', 'Scope Management', 'Backpatching'],
      description: 'Finds the largest among three numbers using nested je/nahin_ta blocks.',
      code: [
        'shuru                                   # int main() {',
        'ank a = 15 mukya                        #     int a = 15;',
        'ank b = 42 mukya                        #     int b = 42;',
        'ank c = 28 mukya                        #     int c = 28;',
        'je (a >= b):                            #     if (a >= b) {',
        '    je (a >= c):                        #         if (a >= c) {',
        '        chhapo a mukya                  #             cout << a << endl;',
        '    nahin_ta:                           #         } else {',
        '        chhapo c mukya                  #             cout << c << endl;',
        'nahin_ta:                               #     } else {',
        '    je (b >= c):                        #         if (b >= c) {',
        '        chhapo b mukya                  #             cout << b << endl;',
        '    nahin_ta:                           #         } else {',
        '        chhapo c mukya                  #             cout << c << endl;',
        'khatam                                  #     } }'
      ].join('\n')
    },
    {
      id: 'while_countdown',
      title: '14. While Loop Countdown (jadon_tak)',
      category: 'Loops',
      level: 'Beginner',
      concepts: ['jadon_tak', 'Control Flow', 'Decrement'],
      description: 'Counts down from 5 to 1 using jadon_tak loop and prints each value.',
      code: [
        'shuru                                   # int main() {',
        'ank ginti = 5 mukya                     #     int ginti = 5;',
        'jadon_tak (ginti > 0):                  #     while (ginti > 0) {',
        '    chhapo ginti mukya                  #         cout << ginti << endl;',
        '    ginti = ginti - 1 mukya             #         ginti = ginti - 1;',
        'chhapo "Khatam!" mukya                  #     cout << "Khatam!" << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'sum_n_loop',
      title: '15. Sum of First N Numbers (Loop Calculation)',
      category: 'Loops',
      level: 'Intermediate',
      concepts: ['jadon_tak', 'Accumulator', 'Scope'],
      description: 'Computes the sum 1 + 2 + ... + 10 using a jadon_tak loop.',
      code: [
        'shuru                                   # int main() {',
        'ank i = 1 mukya                         #     int i = 1;',
        'ank jod = 0 mukya                       #     int jod = 0;',
        'jadon_tak (i <= 10):                    #     while (i <= 10) {',
        '    jod = jod + i mukya                 #         jod = jod + i;',
        '    i = i + 1 mukya                     #         i = i + 1;',
        'chhapo jod mukya                        #     cout << jod << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'factorial_loop',
      title: '16. Factorial Calculation Using Loop',
      category: 'Loops',
      level: 'Intermediate',
      concepts: ['jadon_tak', 'Multiplication', 'Variables'],
      description: 'Calculates 5! (factorial) iteratively using jadon_tak.',
      code: [
        'shuru                                   # int main() {',
        'ank n = 5 mukya                         #     int n = 5;',
        'ank fact = 1 mukya                      #     int fact = 1;',
        'ank k = 1 mukya                         #     int k = 1;',
        'jadon_tak (k <= n):                     #     while (k <= n) {',
        '    fact = fact * k mukya               #         fact = fact * k;',
        '    k = k + 1 mukya                     #         k = k + 1;',
        'chhapo fact mukya                       #     cout << fact << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'nested_loops',
      title: '17. Nested While Loops',
      category: 'Loops',
      level: 'Advanced',
      concepts: ['Nested jadon_tak', 'Control Flow', 'Scope'],
      description: 'Demonstrates nested jadon_tak loops for matrix-style row/column iteration.',
      code: [
        'shuru                                   # int main() {',
        'ank row = 1 mukya                       #     int row = 1;',
        'jadon_tak (row <= 3):                   #     while (row <= 3) {',
        '    ank col = 1 mukya                   #         int col = 1;',
        '    jadon_tak (col <= 3):               #         while (col <= 3) {',
        '        ank gunaa = row * col mukya     #             int gunaa = row * col;',
        '        chhapo gunaa mukya              #             cout << gunaa << endl;',
        '        col = col + 1 mukya             #             col = col + 1;',
        '    row = row + 1 mukya                 #         row = row + 1;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'array_basics',
      title: '18. Array Declaration & Indexing',
      category: 'Arrays',
      level: 'Intermediate',
      concepts: ['Array Declaration', 'Array Indexing', 'Array Backpatching'],
      description: 'Declares an integer array of size 4, assigns elements, and computes an indexed sum.',
      code: [
        'shuru                                                  # int main() {',
        'ank marks[4] mukya                                     #     int marks[4];',
        'marks[0] = 85 mukya                                    #     marks[0] = 85;',
        'marks[1] = 90 mukya                                    #     marks[1] = 90;',
        'marks[2] = 78 mukya                                    #     marks[2] = 78;',
        'marks[3] = 92 mukya                                    #     marks[3] = 92;',
        'ank total = marks[0] + marks[1] + marks[2] + marks[3] mukya # int total = marks[0]+marks[1]+marks[2]+marks[3];',
        'chhapo total mukya                                     #     cout << total << endl;',
        'khatam                                                 # }'
      ].join('\n')
    },
    {
      id: 'array_loop',
      title: '19. Array Traversal with While Loop',
      category: 'Arrays',
      level: 'Advanced',
      concepts: ['Arrays', 'jadon_tak', 'Array Indexing'],
      description: 'Populates and sums an array dynamically using a loop index variable.',
      code: [
        'shuru                                   # int main() {',
        'ank arr[5] mukya                        #     int arr[5];',
        'ank idx = 0 mukya                       #     int idx = 0;',
        'ank sum = 0 mukya                       #     int sum = 0;',
        'jadon_tak (idx < 5):                    #     while (idx < 5) {',
        '    arr[idx] = idx * 10 mukya           #         arr[idx] = idx * 10;',
        '    sum = sum + arr[idx] mukya          #         sum = sum + arr[idx];',
        '    idx = idx + 1 mukya                 #         idx = idx + 1;',
        'chhapo sum mukya                        #     cout << sum << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'icg_representations',
      title: '20. TAC, Quadruples, Triples & Indirect Triples',
      category: 'Intermediate Code Demonstrations',
      level: 'Intermediate',
      concepts: ['TAC', 'Quadruples', 'Triples', 'Indirect Triples'],
      description: 'Multi-operator expression ideal for comparing Quadruples, Triples, and Indirect Triples.',
      code: [
        'shuru                                           # int main() {',
        'ank a = 4 mukya                                 #     int a = 4;',
        'ank b = 5 mukya                                 #     int b = 5;',
        'ank c = 10 mukya                                #     int c = 10;',
        'ank d = 2 mukya                                 #     int d = 2;',
        'ank ans = (a + b) * (c - d) + (a * b) mukya     #     int ans = (a + b) * (c - d) + (a * b);',
        'chhapo ans mukya                                #     cout << ans << endl;',
        'khatam                                          # }'
      ].join('\n')
    },
    {
      id: 'dag_cse',
      title: '21. DAG Common Subexpression Elimination',
      category: 'Optimization Examples',
      level: 'Advanced',
      concepts: ['DAG Optimization', 'Common Subexpression Elimination', 'TAC'],
      description: 'Contains repeated subexpressions (a + b) and (x * y) that the DAG optimizer reuses.',
      code: [
        'shuru                                           # int main() {',
        'ank a = 6 mukya                                 #     int a = 6;',
        'ank b = 4 mukya                                 #     int b = 4;',
        'ank x = (a + b) * 2 mukya                       #     int x = (a + b) * 2;',
        'ank y = (a + b) * 2 + (a + b) mukya             #     int y = (a + b) * 2 + (a + b);',
        'ank z = x + y mukya                             #     int z = x + y;',
        'chhapo z mukya                                  #     cout << z << endl;',
        'khatam                                          # }'
      ].join('\n')
    },
    {
      id: 'loop_opt_unroll',
      title: '22. Scaled Loop Accumulator',
      category: 'Loops',
      level: 'Advanced',
      concepts: ['jadon_tak', 'Variables', 'Arithmetic'],
      description: 'Constant-bound loop computing a scaled accumulator over 6 iterations.',
      code: [
        'shuru                                   # int main() {',
        'ank base = 10 mukya                     #     int base = 10;',
        'ank scale = 3 mukya                     #     int scale = 3;',
        'ank step = 0 mukya                      #     int step = 0;',
        'ank i = 0 mukya                         #     int i = 0;',
        'ank total = 0 mukya                     #     int total = 0;',
        'jadon_tak (i < 6):                      #     while (i < 6) {',
        '    step = base * scale mukya           #         step = base * scale;',
        '    total = total + step + i mukya      #         total = total + step + i;',
        '    i = i + 1 mukya                     #         i = i + 1;',
        'chhapo total mukya                      #     cout << total << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'function_calls',
      title: '23. Functions, Calls & Recursion',
      category: 'Functions',
      level: 'Intermediate',
      concepts: ['kamm', 'vapasi', 'Function Call', 'Recursion'],
      description: 'Calls one function from an expression and another that calls itself.',
      code: [
        'shuru                                   # int main() {',
        'kamm jodo(ank a, ank b):                # int jodo(int a, int b) {',
        '    vapasi a + b mukya                  #     return a + b; }',
        'kamm factorial(ank n):                  # int factorial(int n) {',
        '    je (n <= 1):                        #     if (n <= 1)',
        '        vapasi 1 mukya                  #         return 1;',
        '    vapasi n * factorial(n - 1) mukya   #     return n * factorial(n - 1); }',
        'ank z = jodo(2, 3) * 2 mukya            #     int z = jodo(2, 3) * 2;',
        'chhapo z mukya                          #     cout << z << endl;',
        'chhapo factorial(5) mukya               #     cout << factorial(5) << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'for_range',
      title: '24. For Loop with roko & agla (har)',
      category: 'Loops',
      level: 'Intermediate',
      concepts: ['har', 'vich', 'ton', 'agla', 'roko'],
      description: 'Loops from 1 to 10 (both included), skips 3 and stops at 6.',
      code: [
        'shuru                                   # int main() {',
        'ank jod = 0 mukya                       #     int jod = 0;',
        'har i vich 1 ton 10:                    #     for (int i = 1; i <= 10; i++) {',
        '    je (i == 3):                        #         if (i == 3)',
        '        agla mukya                      #             continue;',
        '    je (i == 6):                        #         if (i == 6)',
        '        roko mukya                      #             break;',
        '    jod = jod + i mukya                 #         jod = jod + i; }',
        'chhapo jod mukya                        #     cout << jod << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'for_each',
      title: '25. For-Each over an Array (har)',
      category: 'Arrays',
      level: 'Intermediate',
      concepts: ['har', 'vich', 'Arrays'],
      description: 'Fills an array with a range loop, then visits every element.',
      code: [
        'shuru                                   # int main() {',
        'ank marks[4] mukya                      #     int marks[4];',
        'har i vich 0 ton 3:                     #     for (int i = 0; i <= 3; i++)',
        '    marks[i] = (i + 1) * 10 mukya       #         marks[i] = (i + 1) * 10;',
        'ank total = 0 mukya                     #     int total = 0;',
        'har m vich marks:                       #     for (int m : marks)',
        '    total = total + m mukya             #         total = total + m;',
        'chhapo total mukya                      #     cout << total << endl;',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'switch_case',
      title: '26. Switch Statement (chuno)',
      category: 'Conditional Statements',
      level: 'Intermediate',
      concepts: ['chuno', 'surat', 'hor'],
      description: 'Selects one block by value. Only the matching surat runs.',
      code: [
        'shuru                                   # int main() {',
        'ank din = 2 mukya                       #     int din = 2;',
        'chuno (din):                            #     switch (din) {',
        '    surat 1:                            #         case 1:',
        '        chhapo "Somvaar" mukya          #             cout << "Somvaar"; break;',
        '    surat 2:                            #         case 2:',
        '        chhapo "Mangalvaar" mukya       #             cout << "Mangalvaar"; break;',
        '    hor:                                #         default:',
        '        chhapo "Hor din" mukya          #             cout << "Hor din"; }',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'do_while',
      title: '27. Do-While Loop (karo)',
      category: 'Loops',
      level: 'Intermediate',
      concepts: ['karo', 'jadon_tak'],
      description: 'The body runs once before the condition is tested.',
      code: [
        'shuru                                   # int main() {',
        'ank n = 1 mukya                         #     int n = 1;',
        'karo:                                   #     do {',
        '    chhapo n mukya                      #         cout << n << endl;',
        '    n = n * 2 mukya                     #         n = n * 2;',
        'jadon_tak (n < 20) mukya                #     } while (n < 20);',
        'khatam                                  # }'
      ].join('\n')
    },
    {
      id: 'boolean_logic',
      title: '28. Boolean Values, na & Negative Numbers',
      category: 'Conditional Statements',
      level: 'Advanced',
      concepts: ['sach_jhooth', 'na', 'ate', 'jan', 'Unary minus'],
      description: 'Stores conditions in variables and groups them with brackets.',
      code: [
        'shuru                                          # int main() {',
        'ank tapmaan = -5 mukya                         #     int tapmaan = -5;',
        'sach_jhooth thand = tapmaan < 0 mukya          #     bool thand = tapmaan < 0;',
        'je (thand ate na (tapmaan == -10)):            #     if (thand && !(tapmaan == -10))',
        '    chhapo "Thand hai" mukya                   #         cout << "Thand hai" << endl;',
        'je ((tapmaan > 30 jan thand) ate tapmaan != 0): #    if ((tapmaan > 30 || thand) && tapmaan != 0)',
        '    chhapo -tapmaan mukya                      #         cout << -tapmaan << endl;',
        'khatam                                         # }'
      ].join('\n')
    }
  ];

  const SAMPLES = {};
  for (const ex of EXAMPLES) {
    SAMPLES[ex.id] = ex.code;
  }

  return {
    EXAMPLES,
    SAMPLES
  };
});
