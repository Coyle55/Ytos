import { Button } from "@repo/design-system/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "./components/header";

const title = "Ytos";
const description = "Ytos autonomous content studio.";

export const metadata: Metadata = {
  title,
  description,
};

const App = () => (
  <>
    <Header page="Dashboard" pages={[]} />
    <div className="flex flex-1 flex-col gap-4 p-8">
      <h1 className="font-semibold text-2xl">Welcome</h1>
      <p className="text-muted-foreground">
        Get started by creating and managing your channels.
      </p>
      <div>
        <Button asChild>
          <Link href="/channels">Go to Channels</Link>
        </Button>
      </div>
    </div>
  </>
);

export default App;
