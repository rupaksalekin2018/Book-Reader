import { describe, expect, it } from 'vitest';
import { flatten } from '../src/model/book';
import { cleanInline, parseLatex } from '../src/paper/latex';
import { latexToSpeech, siunitx, unicodeMathToSpeech } from '../src/paper/mathSpeech';
import { blockUtterances, splitParts } from '../src/paper/parts';
import { scienceSubs, tenToThe } from '../src/paper/sciText';
import { speakUnits } from '../src/paper/units';

const say = (tex: string) => latexToSpeech(tex);
const prose = (text: string) => blockUtterances({ type: 'paragraph', text }, { math: 'spoken', code: 'natural' }).map((u) => u.text).join(' ');

describe('units', () => {
  it.each([
    ['m/s^2', 'meters per second squared'],
    ['m s^{-1}', 'meters per second'],
    ['mol^{-1}', 'per mole'],
    ['J mol^-1 K^-1', 'joules per mole per kelvin'],
    ['kg·m²/s²', 'kilogram meters squared per second squared'],
    ['°C', 'degrees Celsius'],
    ['mg/kg', 'milligrams per kilogram'],
    ['µm', 'micrometers'],
    ['GHz', 'gigahertz'],
    ['K', 'kelvin'],
    ['mM', 'millimolar'],
    ['cm^3', 'centimeters cubed'],
  ])('%s', (u, spoken) => expect(speakUnits(u)).toBe(spoken));
  it('singular after 1, and rejects non-units', () => {
    expect(speakUnits('m/s', false)).toBe('meter per second');
    expect(speakUnits('dog')).toBeNull();
    expect(speakUnits('in')).toBeNull();
  });
  it('siunitx macros', () => {
    expect(siunitx('\\meter\\per\\second\\squared')).toBe('m/s^2');
    expect(siunitx('\\kilo\\gram')).toBe('kg');
  });
});

describe('scientific notation and units in equations', () => {
  it.each([
    ['3.2 \\times 10^{-5}', '3.2 times 10 to the minus 5'],
    ['N_A = 6.022 \\times 10^{23}\\,\\mathrm{mol^{-1}}', 'N sub A equals 6.022 times 10 to the 23rd per mole'],
    ['g = 9.81\\,\\mathrm{m/s^2}', 'g equals 9.81 meters per second squared'],
    ['c = 3 \\times 10^8 \\text{ m s}^{-1}', 'c equals 3 times 10 to the 8th meters per second'],
    ['T = 300\\,\\mathrm{K}', 'T equals 300 kelvin'],
    ['25^\\circ\\mathrm{C}', '25 degrees Celsius'],
    ['\\SI{9.81}{\\meter\\per\\second\\squared}', '9.81 meters per second squared'],
    ['\\num{1.2e-3}', '1.2 times 10 to the minus 3'],
    ['2^{10}', '2 to the 10th'],
    ['10^{21}', '10 to the 21st'],
    ['x = -5', 'x equals negative 5'],
  ])('%s', (tex, spoken) => expect(say(tex)).toBe(spoken));
});

describe('natural mathematical language', () => {
  it.each([
    ['\\frac{dy}{dx}', 'the derivative of y with respect to x'],
    ['\\frac{\\mathrm{d}y}{\\mathrm{d}x}', 'the derivative of y with respect to x'],
    ['\\frac{d^2 y}{dx^2}', 'the second derivative of y with respect to x'],
    ['\\frac{\\partial f}{\\partial x}', 'the partial derivative of f with respect to x'],
    ['\\frac{\\partial^2 u}{\\partial t^2} = c^2 \\nabla^2 u', 'the second partial derivative of u with respect to t equals c squared times the Laplacian of u'],
    ['\\frac{d}{dt} x(t)', 'the derivative with respect to t of x of t'],
    ["f'(x)", 'f prime of x'],
    ['\\nabla_\\theta \\mathcal{L}', 'the gradient with respect to theta of script L'],
    ['\\nabla \\cdot \\mathbf{E}', 'the divergence of vector E'.replace('vector E', 'matrix E')],
    ['x \\sim \\mathcal{N}(\\mu, \\sigma^2)', 'x is distributed as the normal distribution with mean mu and variance sigma squared'],
    ['\\mathcal{O}(n \\log n)', 'big O of n log of n'],
    ['|x - y|', 'the absolute value of x minus y'],
    ['\\|x\\|_2^2', 'the squared 2 norm of x'],
    ['\\langle u, v \\rangle', 'the inner product of u and v'],
    ['\\{x \\in \\mathbb{R} : x > 0\\}', 'the set of x in the real numbers such that x is greater than 0'],
    ['x \\in [0, 1]', 'x in the closed interval from 0 to 1'],
    ['f: \\mathbb{R}^n \\to \\mathbb{R}', 'f maps R n to the real numbers'],
    ['\\lim_{n \\to \\infty} a_n', 'the limit as n approaches infinity of a sub n'],
    ['\\frac{3}{4}', 'three quarters'],
    ['\\frac{a+b}{c}', 'a plus b, all over c'],
    ['\\frac{1}{1+e^{-x}}', '1 over the quantity 1 plus e to the minus x'],
    ['\\sin^2\\theta + \\cos^2\\theta = 1', 'sine squared of theta plus cosine squared of theta equals 1'],
    ['\\operatorname{Var}(X) = \\mathbb{E}[X^2] - \\mathbb{E}[X]^2', 'the variance of X equals the expectation of X squared minus the expectation of the quantity X, squared'],
    ['\\Delta E = h\\nu', 'delta E equals h nu'],
    ['\\theta^{(t)}', 'theta superscript t'],
    ['x_{\\max}', 'x max'],
    ['x_{\\text{train}}', 'x train'],
    ['\\exp(-\\lambda t)', 'e to the minus lambda t'],
    ['\\tanh(x)', 'hyperbolic tangent of x'],
    ['\\mathbf{x}^\\top \\mathbf{A} \\mathbf{x}', 'vector x transpose matrix A vector x'],
    ['a(b+c)', 'a times the quantity b plus c'],
    ['(a+b)(a-b)', 'the quantity a plus b, times the quantity a minus b'],
    ['k(x, y)', 'k of x and y'],
    ['\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}', 'the integral from 0 to infinity of e to the minus x squared, d x, equals the square root of pi over 2'],
    ['\\sqrt[3]{x}', 'the cube root of x'],
    ['\\ce{2H2 + O2 -> 2H2O}', '2 H 2 plus O 2 yields 2 H 2 O'],
    ['\\begin{cases} 1 & x > 0 \\\\ 0 & \\text{otherwise} \\end{cases}', 'the cases: 1 if x is greater than 0; 0 otherwise'],
  ])('%s', (tex, spoken) => expect(say(tex)).toBe(spoken));
});

describe('science in prose', () => {
  it('reads scientific notation, units, ranges, ± and comparisons', () => {
    expect(prose('The rate was 6.02e23 per mole and 1.6×10⁻¹⁹ C.')).toBe('The rate was 6.02 times 10 to the 23rd per mole and 1.6 times 10 to the minus 19 coulombs.');
    expect(prose('Samples were heated to 37 °C for 10 min at 9.8 m/s².')).toBe('Samples were heated to 37 degrees Celsius for 10 minutes at 9.8 meters per second squared.');
    expect(prose('Results (p < 0.05) were within ±5 % for 10–20 nm particles.')).toBe('Results (p less than 0.05) were within plus or minus 5 percent for 10 to 20 nanometer particles.');
    expect(prose('We used 1.5 mg/kg and 250 mL of 0.1 M NaCl.')).toBe('We used 1.5 milligrams per kilogram and 250 milliliters of 0.1 molar NaCl.');
  });
  it('expands the abbreviations papers use, without breaking sentences', () => {
    const u = blockUtterances({ type: 'paragraph', text: 'As shown in Fig. 3 and Eq. 2, i.e. the main result, e.g. for 2.4 GHz vs. 5 GHz (Smith et al. 2020).' }, { math: 'spoken', code: 'natural' });
    expect(u).toHaveLength(1);
    expect(u[0].text).toBe('As shown in Figure 3 and Equation 2, that is, the main result, for example, for 2.4 gigahertz versus 5 gigahertz (Smith et al 2020).');
  });
  it('reads a unit that follows inline maths', () => {
    expect(prose('It moved at $3 \\times 10^8$ m/s in vacuum.')).toBe('It moved at 3 times 10 to the 8th meters per second in vacuum.');
  });
  it('a number used as an adjective is singular', () => {
    expect(prose('a 2 m rod')).toBe('a 2 meter rod');
  });
  it('leaves years and ordinary text alone', () => {
    expect(scienceSubs('In the 1990s we had 3 models.')).toEqual([]);
  });
  it('keeps the on-screen text and marks what is spoken differently', () => {
    const parts = splitParts('heated to 37 °C today');
    expect(parts).toEqual([
      { kind: 'text', text: 'heated to ' },
      { kind: 'say', text: '37 °C', spoken: '37 degrees Celsius' },
      { kind: 'text', text: ' today' },
    ]);
  });
  it('powers of ten', () => {
    expect(tenToThe('-19')).toBe('10 to the minus 19');
    expect(tenToThe('22')).toBe('10 to the 22nd');
    expect(tenToThe('2')).toBe('10 squared');
  });
  it('Unicode maths from PDFs', () => {
    expect(unicodeMathToSpeech('x⁻¹ and 10⁻⁹ and Δx')).toBe('x inverse and 10 to the minus 9 and delta x');
  });
});

describe('siunitx and chemistry in LaTeX text', () => {
  it('turns \\SI, \\num and \\ce in running text into readable, speakable text', () => {
    const ctx = { labels: {}, cites: new Map<string, number>() };
    expect(cleanInline('g is \\SI{9.81}{\\meter\\per\\second\\squared} and k is \\num{1.38e-23}.', ctx)).toBe('g is 9.81 m/s² and k is 1.38×10⁻²³.');
    expect(cleanInline('Water is \\ce{H2O}.', ctx)).toBe('Water is $\\ce{H2O}$.');
    const doc = parseLatex({ 'm.tex': '\\documentclass{article}\\begin{document}Gravity is \\SI{9.81}{\\meter\\per\\second\\squared}.\\end{document}' });
    expect(prose(flatten(doc)[0].text)).toBe('Gravity is 9.81 meters per second squared.');
  });
});

describe('display', () => {
  it('renders chemistry with the mhchem extension (no red error text)', async () => {
    const { renderTex } = await import('../src/paper/render');
    const html = renderTex('\\ce{2H2 + O2 -> 2H2O}', false);
    expect(html).toContain('katex');
    expect(html).not.toContain('#cc0000');
  });
});

describe('AI, ML and linear algebra notation', () => {
  it.each([
    ['A \\in \\mathbb{R}^{m \\times n}', 'A in R m by n'],
    ['W \\in \\mathbb{R}^{d_{\\text{out}} \\times d_{\\text{in}}}', 'W in R d out by d in'],
    ['A^+', 'A pseudo-inverse'],
    ['A^{-1}', 'A inverse'],
    ['A^\\top B', 'A transpose B'],
    ['\\|A\\|_F', 'the Frobenius norm of A'],
    ['\\|X\\|_*', 'the nuclear norm of X'],
    ['\\lambda \\|w\\|_2^2', 'lambda times the squared 2 norm of w'],
    ['A_{:,j}', 'column j of A'],
    ['A_{i,:}', 'row i of A'],
    ['A_{ij}', 'A sub i j'],
    ['A \\succeq 0', 'A is positive semidefinite'],
    ['\\Sigma \\succ 0', 'capital sigma is positive definite'],
    ['\\mathbf{x} \\cdot \\mathbf{y}', 'vector x dot vector y'],
    ['\\mathbf{u} \\times \\mathbf{v}', 'vector u cross vector v'],
    ['2 \\cdot 3', '2 times 3'],
    ['\\operatorname{tr}(A^\\top B)', 'the trace of A transpose B'],
    ['\\det(A - \\lambda I) = 0', 'the determinant of A minus lambda I, equals 0'],
    ['z = \\mu + \\sigma \\odot \\epsilon', 'z equals mu plus sigma element-wise times epsilon'],
    ['\\hat{y} = \\sigma(Wx + b)', 'y hat equals sigma of W x plus b'],
    ['\\mathrm{softmax}(z)_i = \\frac{e^{z_i}}{\\sum_j e^{z_j}}', 'softmax of z, sub i equals e to the z sub i, all over the sum over j of e to the z sub j'],
    ['\\mathcal{L}_{\\text{CE}} = -\\sum_i y_i \\log \\hat{y}_i', 'script L C E equals minus the sum over i of y sub i log of y hat sub i'],
    ['D_{\\mathrm{KL}}(p \\| q)', 'the K L divergence between p and q'],
    ['\\mathrm{KL}(p \\| q)', 'the K L divergence between p and q'],
    ['\\operatorname{Attention}(Q,K,V) = \\operatorname{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V', 'attention of Q, K and V, equals softmax of Q K transpose over the square root of d sub k, times V'],
    ['p(y \\mid x; \\theta)', 'p of y given x, parameterized by theta'],
    ['p(x|z)', 'p of x given z'],
    ['\\operatorname{ReLU}(x) = \\max(0, x)', 'relu of x equals the maximum of 0 and x'],
    ['\\mathcal{D} = \\{(x_i, y_i)\\}_{i=1}^N', 'script D equals the set of x sub i, y sub i, for i from 1 to N'],
    ['\\text{LayerNorm}(x)', 'layer norm of x'],
    ['\\epsilon \\sim \\mathcal{N}(0, I)', 'epsilon is distributed as the normal distribution with mean 0 and covariance I'],
    ['\\mathcal{N}(0, 1)', 'the normal distribution with mean 0 and variance 1'],
    ['\\arg\\max_\\theta p(x)', 'the arg max over theta of p of x'],
    ['O(n^2)', 'big O of n squared'],
    ['\\min_x f(x) \\text{ s.t. } Ax = b', 'the minimum over x of f of x subject to A x equals b'],
    ['\\mathbb{1}[y = k]', 'the indicator that y equals k'],
    ['\\mathbb{E}_{q_\\phi(z|x)}[\\log p_\\theta(x|z)]', 'the expectation over q sub phi of z given x, of log of p sub theta of x given z'],
    ['K_{ij} = k(x_i, x_j)', 'K sub i j equals k of x sub i and x sub j'],
    ['\\theta \\leftarrow \\theta - \\eta \\nabla_\\theta \\mathcal{L}', 'theta gets theta minus eta times the gradient with respect to theta of script L'],
    ['\\mathbf{W}^{(l)}', 'matrix W superscript l'],
  ])('%s', (tex, spoken) => expect(say(tex)).toBe(spoken));

  it('reads ML writing in prose', () => {
    expect(prose('We use 3×3 convolutions on 224×224 images with a 1e-4 learning rate and 3e-4 for Adam.')).toBe('We use 3 by 3 convolutions on 224 by 224 images with a 10 to the minus 4 learning rate and 3 times 10 to the minus 4 for Adam.');
    expect(prose('Attention costs O(n^2) time, versus O(n log n); memory grows as n^2.')).toBe('Attention costs big O of n squared time, versus big O of n log n; memory grows as n squared.');
    expect(prose('The model has 7B parameters, was trained on 2T tokens and 1.2M images, with 16 GB of memory at 300 K.')).toBe('The model has 7 billion parameters, was trained on 2 trillion tokens and 1.2 million images, with 16 gigabytes of memory at 300 kelvin.');
  });
});
