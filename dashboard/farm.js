// Launch Radar's farm plans, as the page derives them.
//
// This file holds no DOM code: it is pure functions of a row's own figures
// (category, chains, TVL, age), so the page's plans and board.json's plans are
// the same derivation, written twice from the same rules. No protocol name is
// special-cased: the category, the chain, the TVL tier and the age decide
// every word.
(function () {
  'use strict';

  var GAS = {
    Ethereum: 'ETH',
    Arbitrum: 'ETH',
    Optimism: 'ETH',
    Base: 'ETH',
    Linea: 'ETH',
    'zkSync Era': 'ETH',
    Scroll: 'ETH',
    Blast: 'ETH',
    Polygon: 'POL',
    Binance: 'BNB',
    Solana: 'SOL',
    Avalanche: 'AVAX',
    Tron: 'TRX',
    Bitcoin: 'BTC',
    'Hyperliquid L1': 'HYPE',
    Monad: 'MON',
    Berachain: 'BERA',
    Sui: 'SUI',
    Aptos: 'APT',
    Sei: 'SEI',
    Gnosis: 'xDAI',
    Fantom: 'FTM',
    Mantle: 'MNT',
    Starknet: 'STRK',
    NEAR: 'NEAR',
    Ton: 'TON',
    Ripple: 'XRP',
    Stellar: 'XLM',
    Flare: 'FLR',
    Plasma: 'XPL',
    Ink: 'ETH',
    Algorand: 'ALGO',
    Arc: 'USDC',
    RISE: 'ETH',
    Bittensor: 'TAO',
    BSquared: 'BTC',
    Noble: 'USDC',
    'World Chain': 'ETH',
    Mezo: 'BTC',
    Manta: 'MANTA',
    Provenance: 'HASH',
    Morph: 'ETH',
    XION: 'XION',
    RSK: 'RBTC',
    Stable: 'USDT0',
    'Reya Network': 'ETH',
    Ronin: 'RON',
    Klaytn: 'KLAY',
    'Plume Mainnet': 'PLUME',
    Stacks: 'STX',
    Canton: 'CC',
    Fluent: 'FLUENT',
    'Bifrost Network': 'BFC',
    Qubic: 'QUBIC',
    Proton: 'XPR',
    'Robinhood Chain': 'ETH',
    Pharos: 'PHRS'
  };

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function gasToken(chain) { return GAS[chain] || 'gas'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1000000000) return 200;
    if (p.tvl_usd >= 100000000) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 60;
    if (age < 180) return 90;
    if (age < 365) return 60;
    return 45;
  }

  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and leave the position open so it earns interest.';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + '’s busiest pool on ' + chain + ' and keep the position in range.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + '’s highest-yield vault on ' + chain + ' and leave the shares untouched.';
    if (c.indexOf('risk curator') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' curated vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('staking') >= 0) return 'Stake $' + capital + ' of the chain’s staking asset through ' + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged trade on ' + chain + '.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and take one small market position.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of ' + name + '’s yield-bearing asset on ' + chain + ' and hold it for the yield.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('anchor') >= 0) return 'Deposit $' + capital + ' of BTC-backed collateral through ' + name + ' on ' + chain + ' and hold the position.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0) return 'Top up or repay a small amount on ' + name + ' once a week so the wallet shows fresh activity.';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Swap a small amount through a ' + name + ' pool once a week and leave a little liquidity in place.';
    if (c.indexOf('yield') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Compound or re-deposit a small amount into ' + name + ' once a week instead of letting the position sit idle.';
    if (c.indexOf('staking') >= 0) return 'Restake the rewards ' + name + ' pays once a week so the staked balance keeps growing.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Open and close one small trade on ' + name + ' once a week and keep the margin posted.';
    if (c.indexOf('rwa') >= 0 || c.indexOf('stable') >= 0) return 'Check ' + name + '’s yield once a week and add a small amount while the rate holds.';
    return 'Make one real action on ' + name + ' once a week, such as a deposit, a swap or a vote, and keep the wallet active.';
  }

  function pointsFor(p) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Open ' + name + '’s vault page and check the vault points for your wallet before you move anything.';
    if (c.indexOf('staking') >= 0) return 'Open ' + name + '’s staking page and check your staked balance and any points it shows.';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Open ' + name + '’s rewards page and check the liquidity points your wallet has earned.';
    return 'Open ' + name + '’s own points or rewards page and check your wallet’s balance there before you withdraw.';
  }

  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol’s own page.';
    return s;
  }

  // The farm plan: six steps, each an action with a cost and a time.
  function farmStepsFor(p) {
    var chain = chainOf(p);
    var gas = gasToken(chain);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gasFee = capital >= 200 ? 8 : 4;
    return [
      { text: 'Set up a fresh wallet for ' + p.name + ' only, fund it with $' + capital + ' of USDC plus a little ' + gas + ' on ' + chain + ' for gas, and keep its seed phrase offline.', cost: 'about $3 of gas for the first transaction', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gasFee + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(p), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot of the protocol. Total sunk gas over the hold is about $' + (3 + gasFee + 2 * Math.ceil(hold / 7)) + ', so an airdrop worth more than that breaks even and the $' + capital + ' capital is recoverable if the position holds.', cost: 'the $' + capital + ' stays in the position, about $' + (3 + gasFee + 2 * Math.ceil(hold / 7)) + ' of gas in all', time: hold + ' days' },
      { text: pointsFor(p) + ' Claim only from the link the protocol itself publishes, and never pay anyone to claim for you.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction for ' + p.name + ' in a farm log, and set a reminder to unwind the position if its TVL falls by half or its points page closes.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  var api = { farmStepsFor: farmStepsFor, capitalFor: capitalFor, holdDaysFor: holdDaysFor, gasToken: gasToken };
  if (typeof window !== 'undefined') window.RADAR_FARM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
