import { trpc } from "@/lib/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { getAccessToken, supabase } from "./lib/auth";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof TRPCClientError && error.data?.httpStatus === 401) && count < 2,
    },
  },
});

// A 401 from the API means the session is no longer valid: sign out so the login screen shows.
const handleError = (error: unknown) => {
  if (error instanceof TRPCClientError && error.data?.httpStatus === 401) void supabase.auth.signOut();
};
queryClient.getQueryCache().subscribe(e => e.type === "updated" && e.action.type === "error" && handleError(e.query.state.error));
queryClient.getMutationCache().subscribe(e => e.type === "updated" && e.action.type === "error" && handleError(e.mutation.state.error));

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async headers() {
        const token = await getAccessToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
