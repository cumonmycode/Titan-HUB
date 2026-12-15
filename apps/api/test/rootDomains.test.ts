import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRootDomains, rootDomainOf, subdomainOf } from '../src/lib/rootDomains.js'

const ROOTS = ['titanpos.ru', 'mafhub.pro'] as const

test('без настроек принимает оба домена, старый — первым', () => {
  assert.deepEqual(parseRootDomains(undefined, undefined), ['mafhub.pro', 'titanpos.ru'])
})

test('ROOT_DOMAIN ставит свой домен первым и не дублирует', () => {
  assert.deepEqual(parseRootDomains(undefined, 'mafhub.pro'), ['mafhub.pro', 'titanpos.ru'])
  assert.deepEqual(parseRootDomains('', ' Example.COM. '), ['example.com', 'mafhub.pro', 'titanpos.ru'])
})

test('ROOT_DOMAINS задаёт список целиком', () => {
  assert.deepEqual(parseRootDomains(' mafhub.pro , titanpos.ru,,mafhub.pro', 'other.ru'), ['mafhub.pro', 'titanpos.ru'])
})

test('клуб находится на обоих доменах по одной метке', () => {
  assert.equal(subdomainOf('kbr.titanpos.ru', ROOTS), 'kbr')
  assert.equal(subdomainOf('kbr.mafhub.pro', ROOTS), 'kbr')
  assert.equal(subdomainOf('a.b.mafhub.pro', ROOTS), 'a.b')
})

test('сам домен и чужие хосты не дают поддомена', () => {
  assert.equal(subdomainOf('mafhub.pro', ROOTS), '')
  assert.equal(rootDomainOf('mafhub.pro', ROOTS), 'mafhub.pro')
  assert.equal(rootDomainOf('evilmafhub.pro', ROOTS), null)
  assert.equal(rootDomainOf('kbr.mafhub.pro.evil.ru', ROOTS), null)
  assert.equal(subdomainOf('titanmafia.ru', ROOTS), '')
})

test('вложенный базовый домен выигрывает у внешнего', () => {
  assert.equal(rootDomainOf('kbr.club.example.com', ['example.com', 'club.example.com']), 'club.example.com')
})
