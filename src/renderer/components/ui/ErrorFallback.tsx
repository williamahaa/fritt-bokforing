import { FallbackProps } from 'react-error-boundary'
import { Button } from './Button'

export function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  const message =
    error instanceof Error ? error.message : 'Ett oväntat fel inträffade.'
  return (
    <div
      role="alert"
      aria-labelledby="error-fallback-title"
      className="flex flex-col items-center justify-center h-full gap-4 p-8"
    >
      <div className="text-destructive text-4xl" aria-hidden="true">
        ⚠️
      </div>
      <h2 id="error-fallback-title" className="text-lg font-semibold">
        Något gick fel
      </h2>
      <p className="text-sm text-muted-foreground max-w-md text-center">
        {message}
      </p>
      <Button onClick={resetErrorBoundary}>Försök igen</Button>
    </div>
  )
}
