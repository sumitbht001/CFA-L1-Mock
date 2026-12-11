/* One curriculum-aligned sample question per QM chapter, tagged source:"sample" (removable in one click). */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'samples', ['util'], function (util) {
  'use strict';
  const S = [
    { module: '1.0.6', los: 'Calculate the present value of an ordinary annuity', q: 'An investor will receive $2,000 at the end of each year for 10 years. At an annual discount rate of 7%, the present value of these payments is closest to:', A: '$14,047', B: '$15,030', C: '$20,000', ans: 'A',
      why: 'This is an ordinary annuity (payments at the end of each year). PV = 2,000 × [1 − 1.07^−10] / 0.07 = 2,000 × 7.02358 = $14,047.16.',
      wrong: { B: '$15,030 treats the payments as an annuity due (beginning of each year): 14,047.16 × 1.07.', C: '$20,000 adds the payments without discounting them.' }, keys: 'N=10 → I/Y=7 → PMT=2000 → FV=0 → CPT PV = −14,047.16' },
    { module: '1.1.1', los: 'Calculate and interpret the geometric mean return', q: 'A fund returned 20%, −10% and 15% in three consecutive years. Its geometric mean annual return is closest to:', A: '7.49%', B: '8.07%', C: '8.33%', ans: 'A',
      why: 'Geometric mean = [(1.20)(0.90)(1.15)]^(1/3) − 1 = 1.242^(1/3) − 1 = 1.0749 − 1 = 7.49%.',
      wrong: { B: '8.07% divides the 24.2% holding period return by three, which ignores compounding.', C: '8.33% is the arithmetic mean, (20 − 10 + 15) / 3.' }, keys: '1.2 × 0.9 × 1.15 = 1.242 → yˣ → 3 → 1/x → = 1.0749' },
    { module: '1.2.1', los: 'Calculate the price of a fixed-income instrument using TVM', q: 'A 3-year, annual-pay bond with a 5% coupon and a par value of $1,000 is priced to yield 6%. Its price is closest to:', A: '$972.91', B: '$973.27', C: '$1,000.00', ans: 'B',
      why: 'Price = 50/1.06 + 50/1.06^2 + 1,050/1.06^3 = 47.17 + 44.50 + 881.60 = $973.27. The bond trades below par because its coupon rate is below its yield.',
      wrong: { A: '$972.91 wrongly uses semiannual periods (N=6, I/Y=3, PMT=25) for an annual-pay bond.', C: '$1,000.00 discounts at the coupon rate instead of the 6% yield.' }, keys: 'N=3 → I/Y=6 → PMT=50 → FV=1000 → CPT PV = −973.27' },
    { module: '1.3.2', los: 'Calculate and interpret the sample standard deviation', q: 'A sample of five annual returns is 4%, 8%, −2%, 10% and 5%. The sample standard deviation is closest to:', A: '4.10%', B: '4.58%', C: '21.00%', ans: 'B',
      why: 'Mean = 25/5 = 5%. Squared deviations: 1, 9, 49, 25, 0 = 84. Sample variance = 84 / (5 − 1) = 21, so s = √21 = 4.58%.',
      wrong: { A: '4.10% divides by n = 5 (the population formula) instead of n − 1.', C: '21.00 is the sample variance (in %²), not the standard deviation.' }, keys: '2ND DATA → X01=4, X02=8, X03=−2, X04=10, X05=5 → 2ND STAT → ↓ Sx = 4.58' },
    { module: '1.4.3', los: 'Calculate an unconditional probability using the total probability rule', q: 'The probability that the economy expands is 60%. If it expands, a stock rises with probability 70%; if it does not, the stock rises with probability 20%. The probability that the stock rises is closest to:', A: '42%', B: '45%', C: '50%', ans: 'C',
      why: 'Total probability rule: P(rise) = P(rise | expand) × P(expand) + P(rise | no expansion) × P(no expansion) = 0.70 × 0.60 + 0.20 × 0.40 = 0.42 + 0.08 = 0.50.',
      wrong: { A: '42% is only the joint probability of expansion and a rise; it leaves out the no-expansion branch.', B: '45% is the simple average of 70% and 20%, which ignores the branch probabilities.' }, keys: '' },
    { module: '1.5.1', los: 'Calculate the standard deviation of a two-asset portfolio', q: 'A portfolio is 60% in Stock X (standard deviation 20%) and 40% in Stock Y (standard deviation 30%). The correlation between X and Y is 0.25. The portfolio standard deviation is closest to:', A: '16.97%', B: '18.97%', C: '24.00%', ans: 'B',
      why: 'σp² = 0.6²(0.20)² + 0.4²(0.30)² + 2(0.6)(0.4)(0.25)(0.20)(0.30) = 0.0144 + 0.0144 + 0.0072 = 0.0360, so σp = √0.036 = 18.97%.',
      wrong: { A: '16.97% leaves out the covariance term, as if the correlation were zero.', C: '24.00% is the weighted average of the standard deviations, which is only right if the correlation is +1.' }, keys: '' },
    { module: '1.6.2', los: 'Calculate probabilities for a normally distributed variable using z-values', q: 'Annual returns on a portfolio are normally distributed with a mean of 8% and a standard deviation of 12%. The probability of a return below −4% is closest to:', A: '15.87%', B: '31.74%', C: '34.13%', ans: 'A',
      why: 'z = (−4 − 8) / 12 = −1.00. From the z-table, P(Z < −1.00) = 1 − 0.8413 = 0.1587, or 15.87%.',
      wrong: { B: '31.74% is the probability of being more than one standard deviation away on either side (both tails).', C: '34.13% is the probability of falling between −1 standard deviation and the mean.' }, keys: '' },
    { module: '1.7.3', los: 'Calculate probabilities of outcomes in a binomial model', q: 'A stock priced at $50 moves up by a factor of 1.2 or down by a factor of 1/1.2 each period, and the probability of an up move is 0.55. After two periods, the probability that the stock is back at $50 is closest to:', A: '24.75%', B: '30.25%', C: '49.50%', ans: 'C',
      why: 'The price returns to $50 after one up and one down move, in either order. There are two such paths: 2 × 0.55 × 0.45 = 0.495, or 49.50%.',
      wrong: { A: '24.75% counts only one of the two up-down paths.', B: '30.25% (0.55²) is the probability of two up moves.' }, keys: '' },
    { module: '1.8.1', los: 'Calculate the standard error of the sample mean', q: 'A population has a standard deviation of 18%. For a random sample of 36 observations, the standard error of the sample mean is closest to:', A: '0.50%', B: '3.00%', C: '18.00%', ans: 'B',
      why: 'Standard error = σ / √n = 18% / √36 = 18% / 6 = 3.00%.',
      wrong: { A: '0.50% divides by n (36) instead of √n.', C: '18.00% is the population standard deviation, not the standard error of the mean.' }, keys: '' },
    { module: '1.9.2', los: 'Calculate the test statistic for a test of a single mean', q: 'An analyst tests whether a fund\'s mean monthly return differs from zero. A sample of 49 months has a mean of 0.6% and a standard deviation of 2.1%. The t-statistic is closest to:', A: '0.29', B: '2.00', C: '14.00', ans: 'B',
      why: 't = (sample mean − hypothesised mean) / (s / √n) = (0.6 − 0) / (2.1 / √49) = 0.6 / 0.3 = 2.00.',
      wrong: { A: '0.29 divides by the standard deviation without scaling it by √n.', C: '14.00 divides by s / n instead of s / √n.' }, keys: '' },
    { module: '1.9A.1', los: 'Calculate a predicted value from a simple linear regression', q: 'In a simple linear regression of a stock\'s excess return on the market\'s excess return, the estimated intercept is 0.4% and the estimated slope is 1.3. If the market excess return is 5%, the predicted stock excess return is closest to:', A: '1.70%', B: '6.50%', C: '6.90%', ans: 'C',
      why: 'Predicted Y = b0 + b1 × X = 0.4% + 1.3 × 5% = 0.4% + 6.5% = 6.90%.',
      wrong: { A: '1.70% adds the intercept and the slope without multiplying the slope by X.', B: '6.50% leaves out the intercept.' }, keys: '' },
    { module: '1.9C.1', los: 'Describe the characteristics of Big Data', q: 'Which of the following is least likely one of the characteristics commonly used to describe Big Data?', A: 'Volume', B: 'Validity', C: 'Veracity', ans: 'B',
      why: 'Big Data is usually described by its volume, velocity and variety, and often a fourth V, veracity (how reliable the data are). "Validity" is not one of the standard Vs.',
      wrong: { A: 'Volume, the sheer quantity of data, is a core characteristic of Big Data.', C: 'Veracity, the credibility and reliability of the data sources, is commonly added as the fourth V.' }, keys: '' }
  ];
  function list(now) {
    return S.map(s => Object.assign({ id: 'sample-' + util.stemId(s.q).slice(1), topic: 'QM', diff: 'exam', source: 'sample', note: '', flagged: false, reported: false, created: now || 0 }, s));
  }
  return { list };
});
