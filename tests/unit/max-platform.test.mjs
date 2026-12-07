import test from 'node:test'
import assert from 'node:assert/strict'

import { MAX_USER_ID_OFFSET, maxAdapter, toMaxAppUserId } from '../../src/platform/max.adapter.js'
import { createAuthPort } from '../../src/auth/authPort.js'

test('toMaxAppUserId maps positive MAX ids into JS-safe namespace without collisions', () => {
  const mapped = toMaxAppUserId(15295621)
  assert.equal(mapped, MAX_USER_ID_OFFSET + 15295621)
  assert.equal(Number.isSafeInteger(mapped), true)
  assert.equal(toMaxAppUserId(0), null)
  assert.equal(toMaxAppUserId(-5), null)
  assert.equal(toMaxAppUserId(null), null)
})

test('maxAdapter reads user, initData and start_param from window.WebApp', async () => {
  const previousWindow = globalThis.window
  const initData =
    'auth_date=1760000000&start_param=morning_v1__src_max_bio&user=%7B%22id%22%3A42001%2C%22first_name%22%3A%22Andrey%22%7D&hash=abc'

  globalThis.window = {
    WebApp: {
      initData,
      initDataUnsafe: {
        user: { id: 42001, first_name: 'Andrey', username: 'smira' },
        start_param: 'morning_v1__src_max_bio',
      },
      ready() {},
    },
    location: { search: '', hash: '' },
  }

  try {
    assert.equal(maxAdapter.name, 'max')
    assert.equal(maxAdapter.authScheme, 'max')
    assert.equal(maxAdapter.getInitData(), initData)
    assert.equal(maxAdapter.getStartParam(), 'morning_v1__src_max_bio')

    const user = await maxAdapter.requestAuth({ timeoutMs: 100, intervalMs: 10 })
    assert.equal(user.id, MAX_USER_ID_OFFSET + 42001)
    assert.equal(user.raw_max_id, 42001)
    assert.equal(user.first_name, 'Andrey')

    const port = createAuthPort(maxAdapter)
    const session = await port.restore()
    assert.equal(session.status, 'authenticated')
    assert.equal(session.provider, 'max')
    assert.equal(session.userId, MAX_USER_ID_OFFSET + 42001)
  } finally {
    globalThis.window = previousWindow
  }
})
