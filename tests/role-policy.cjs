const {test} = require('node:test');
const assert = require('node:assert/strict');
const {parseRoleChanges, mergeRoleClaims, removedRoles, isBootstrapEmailAllowed} = require('../functions/lib/rolePolicy.js');

test('grant preserves unrelated and existing claims without mutating the input', () => {
  const original = {admin:true, tenant:{id:'faculty'}};
  assert.deepEqual(mergeRoleClaims(original, {donation_admin:true}), {admin:true,tenant:{id:'faculty'},donation_admin:true});
  assert.deepEqual(original, {admin:true,tenant:{id:'faculty'}});
});
test('revocation deletes keys and identifies only existing granted roles', () => {
  assert.deepEqual(mergeRoleClaims({admin:true,donation_admin:true}, {donation_admin:false}), {admin:true});
  assert.deepEqual(removedRoles({donation_admin:true}, {donation_admin:false}), ['donation_admin']);
  assert.deepEqual(removedRoles({}, {donation_admin:false}), []);
  assert.deepEqual(mergeRoleClaims({}, {donation_admin:false}), {});
});
test('parse accepts only nonempty own boolean role changes', () => {
  assert.deepEqual(parseRoleChanges({scholarship_admin:true,donation_admin:false}), {scholarship_admin:true,donation_admin:false});
  for (const invalid of [{},null,[],true,{admin:1},{admin:null},{other:true},JSON.parse('{"__proto__":true}'),{constructor:true},Object.create({admin:true})]) {
    assert.throws(() => parseRoleChanges(invalid), {code:'invalid-argument'});
  }
});
test('bootstrap allowlist matches normalized exact addresses and denies empty and lookalikes', () => {
  assert.equal(isBootstrapEmailAllowed('Officer@nu.ac.th', ' officer@nu.ac.th , other@nu.ac.th'), true);
  for (const email of ['someone@nu.ac.th','officer@nu.ac.th.evil','officer+extra@nu.ac.th','xofficer@nu.ac.th','']) {
    assert.equal(isBootstrapEmailAllowed(email,'officer@nu.ac.th'), false);
  }
  assert.equal(isBootstrapEmailAllowed('officer@nu.ac.th',''), false);
});
