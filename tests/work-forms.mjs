import assert from 'node:assert/strict'

// Both preview and installed apps must handle local form events while the browser
// blocks even a direct form POST back to the lab host. Only a disposable fixture is used.
export async function assertLocalForms(page, view) {
  const sink = new URL('/form-test', page.url()).href
  const requests = []
  const observe = (request) => {
    if (request.url() === sink) requests.push(request.method())
  }
  page.on('request', observe)
  try {
    const result = await view.locator('body').evaluate(async (body, target) => {
      const form = document.createElement('form')
      form.action = target
      form.method = 'post'
      body.append(form)
      let submitted = false
      form.addEventListener(
        'submit',
        (e) => {
          e.preventDefault()
          submitted = true
        },
        { once: true },
      )
      form.requestSubmit()
      const directive = await new Promise((resolve) => {
        const violation = (e) => {
          if (e.effectiveDirective === 'form-action') done('form-action')
        }
        const done = (value) => {
          clearTimeout(timer)
          document.removeEventListener('securitypolicyviolation', violation)
          resolve(value)
        }
        const timer = setTimeout(() => done('no violation'), 3000)
        document.addEventListener('securitypolicyviolation', violation)
        form.submit()
      })
      form.remove()
      return { submitted, directive }
    }, sink)
    assert.deepEqual(result, { submitted: true, directive: 'form-action' })
    assert.deepEqual(requests, [])
  } finally {
    page.off('request', observe)
  }
}
