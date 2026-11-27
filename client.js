window.__ModuleLoader__.load({
  id: '@local/dsh-browser-runtime',
  factory() {
    return {
      inject: ['sessions'],
      apply(ctx) {
        ctx.on('command/executed', (sessionId, name, result) => {
          if (name !== 'browser-check' || !result.text) return
          const scope = ctx.get('sessions').scope(sessionId)
          const conversation = scope?.get('conversation')
          conversation?.input.for(scope).notify(result.kind === 'error' ? 'error' : 'info', result.text)
        })
      },
    }
  },
})
