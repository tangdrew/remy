# Loading States and Error Handling

This directory contains reusable loading state and error handling components for the Remy web client.

## Loading States

### ThreadListSkeleton

Skeleton loader for thread list items.

```tsx
import { ThreadListSkeleton } from '@/components/LoadingStates';

function ThreadList() {
  const { threads, isLoading } = useThreads();
  
  if (isLoading) return <ThreadListSkeleton count={5} />;
  
  return <div>{/* render threads */}</div>;
}
```

### MessageSkeleton

Skeleton loader for chat messages.

```tsx
import { MessageSkeleton } from '@/components/LoadingStates';

function ChatView() {
  const { messages, isLoading } = useMessages();
  
  if (isLoading) return <MessageSkeleton count={3} />;
  
  return <div>{/* render messages */}</div>;
}
```

### WorkerCardSkeleton

Skeleton loader for worker cards.

```tsx
import { WorkerCardSkeleton } from '@/components/LoadingStates';

function WorkerGrid() {
  const { workers, isLoading } = useWorkers();
  
  if (isLoading) return <WorkerCardSkeleton count={3} />;
  
  return <div>{/* render workers */}</div>;
}
```

### ConnectionStatusBanner

Displays connection status at the top of the page.

```tsx
import { ConnectionStatusBanner } from '@/components/LoadingStates';

function Layout() {
  const { connectionStatus } = useConnection();
  
  return (
    <div>
      <ConnectionStatusBanner status={connectionStatus} />
      {/* rest of layout */}
    </div>
  );
}
```

### OfflineIndicator

Shows a fixed indicator when offline.

```tsx
import { OfflineIndicator } from '@/components/LoadingStates';

function App() {
  const isOffline = !navigator.onLine;
  
  return (
    <div>
      <OfflineIndicator isOffline={isOffline} />
      {/* rest of app */}
    </div>
  );
}
```

### LoadingIndicator

Generic loading spinner with optional message.

```tsx
import { LoadingIndicator } from '@/components/LoadingStates';

function DataView() {
  if (isLoading) return <LoadingIndicator message="Fetching data..." />;
  
  return <div>{/* content */}</div>;
}
```

## Error Handling

### ErrorBoundary

React Error Boundary that catches JavaScript errors and displays a fallback UI with retry functionality.

```tsx
import { ErrorBoundary } from '@/components/ErrorBoundary';

function App() {
  return (
    <ErrorBoundary onError={(error, errorInfo) => {
      // Log to error tracking service
      console.error(error, errorInfo);
    }}>
      <YourApp />
    </ErrorBoundary>
  );
}
```

With custom fallback:

```tsx
<ErrorBoundary fallback={<div>Custom error UI</div>}>
  <YourComponent />
</ErrorBoundary>
```

With reset keys (resets when keys change):

```tsx
<ErrorBoundary resetKeys={[userId, threadId]}>
  <YourComponent />
</ErrorBoundary>
```

### InlineError

Simple inline error display without full page replacement.

```tsx
import { InlineError } from '@/components/ErrorBoundary';

function DataView() {
  const { data, error, refetch } = useQuery();
  
  if (error) {
    return <InlineError error={error} onRetry={refetch} />;
  }
  
  return <div>{/* render data */}</div>;
}
```

## Toast Notifications

Toast utilities using Sonner for user feedback.

### Setup

Add the Toaster component to your root layout:

```tsx
import { Toaster } from 'sonner';

function RootLayout() {
  return (
    <div>
      <Toaster position="top-right" />
      {/* rest of app */}
    </div>
  );
}
```

### Usage

```tsx
import { toast } from '@/lib/toast';

// Success
toast.success('Changes saved!');

// Error
toast.error('Failed to save', 'Please try again');

// Info
toast.info('New message received');

// Warning
toast.warning('You are running low on credits');

// Promise (with loading/success/error states)
toast.promise(
  saveData(),
  {
    loading: 'Saving...',
    success: 'Saved successfully!',
    error: 'Failed to save',
  }
);

// Helper for async operations
import { withToast } from '@/lib/toast';

await withToast(saveData(), {
  loading: 'Saving...',
  success: 'Saved!',
  error: 'Failed to save',
});

// Error handler utility
import { handleError } from '@/lib/toast';

try {
  await riskyOperation();
} catch (error) {
  handleError(error, 'Operation failed');
}
```

## Retry Mechanisms

### Retry Button in Error Boundary

The ErrorBoundary component includes a built-in retry button that resets the error state.

### Custom Retry with InlineError

```tsx
function DataComponent() {
  const [retryCount, setRetryCount] = useState(0);
  const { data, error } = useFetch(url, { key: retryCount });
  
  if (error) {
    return (
      <InlineError 
        error={error} 
        onRetry={() => setRetryCount(c => c + 1)} 
      />
    );
  }
  
  return <div>{/* render data */}</div>;
}
```

### Exponential Backoff Retry

```tsx
async function fetchWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  delay = 1000
): Promise<T> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      
      toast.warning(`Retry ${i + 1}/${maxRetries}...`);
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

// Usage
try {
  const data = await fetchWithRetry(() => fetchData());
} catch (error) {
  handleError(error);
}
```
