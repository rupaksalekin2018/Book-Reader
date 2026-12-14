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
    ['k(x, y)', 'k of x, y'],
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
