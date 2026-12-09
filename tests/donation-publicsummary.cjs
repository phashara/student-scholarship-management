const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names, globals = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(`${source}\n({${names.join(',')}})`, {
    console, Error, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean,
    ...globals,
  });
}

// publicSummary imports totalRaised; the loader strips imports, so it is
// injected rather than reimplemented here -- a second copy of the arithmetic
// would make this suite agree with itself and not with the code.
const { totalRaised } = loadTs('functions/src/donations/fundMath.ts', ['totalRaised']);

const { buildPublicFundSummary } = loadTs(
  'functions/src/donations/publicSummary.ts', ['buildPublicFundSummary'], { totalRaised });

// I5 from the final review: a donor is asked to attach a slip for a transfer
// they have no way to make -- no bank, no account number, no QR anywhere on
// the page. storage.rules already carves out public_fund_assets as world
// readable precisely so the un-signed-in donor page can show the QR.
//
// These are advertised figures, not donor data: the account exists to be
// published. The allowlist still decides, so nothing else can ride along.
test('the public summary carries what a donor needs in order to transfer', () => {
  const out = buildPublicFundSummary({
    title: 'กองทุนทดสอบ', fundType: 'named_fund', status: 'active',
    targetAmount: 1000000, totalConfirmedAmount: 250000, confirmedDonorCount: 3,
    receivingAccountDisplay: {
      bankName: 'ธนาคารกรุงไทย', accountName: 'คณะสังคมศาสตร์', accountNumber: '123-4-56789-0',
      qrAssetPath: 'public_fund_assets/f1/qr-1.png',
    },
  });
  assert.equal(out.receivingAccountDisplay.bankName, 'ธนาคารกรุงไทย');
  assert.equal(out.receivingAccountDisplay.accountNumber, '123-4-56789-0');
  assert.equal(out.receivingAccountDisplay.qrAssetPath, 'public_fund_assets/f1/qr-1.png');
});

test('the account projection is an allowlist too', () => {
  const out = buildPublicFundSummary({
    title: 'ก', fundType: 'named_fund', status: 'active',
    targetAmount: 1, totalConfirmedAmount: 1, confirmedDonorCount: 1,
    receivingAccountDisplay: {
      bankName: 'ธ', accountName: 'ช', accountNumber: '1',
      internalNote: 'ห้ามเผยแพร่', signatoryIdCard: '1234567890121',
    },
  });
  assert.deepEqual(Object.keys({ ...out.receivingAccountDisplay }).sort(),
    ['accountName', 'accountNumber', 'bankName']);
});

test('a fund with no account configured still projects cleanly', () => {
  const out = buildPublicFundSummary({
    title: 'ก', fundType: 'general_pool', status: 'active',
    targetAmount: 0, totalConfirmedAmount: 0, confirmedDonorCount: 0,
  });
  assert.equal(out.receivingAccountDisplay, undefined);
});
