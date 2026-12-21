import * as React from 'react'
import * as jsxDevRuntime from 'react/jsx-dev-runtime'
import * as jsxRuntime from 'react/jsx-runtime'

declare global {
  var __PET_RUNTIME__:
    | {
        React: typeof React
        jsxRuntime: typeof jsxRuntime
        jsxDevRuntime: typeof jsxDevRuntime
      }
    | undefined
}

globalThis.__PET_RUNTIME__ = { React, jsxRuntime, jsxDevRuntime }
