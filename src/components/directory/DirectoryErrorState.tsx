
import React from 'react';
import { Link } from "react-router-dom";
import { AlertCircle, RefreshCw, Home } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface DirectoryErrorStateProps {
  error: string;
  onRetry?: () => void;
  retrying?: boolean;
}

const DirectoryErrorState: React.FC<DirectoryErrorStateProps> = ({ error, onRetry, retrying }) => {
  return (
    <div className="flex items-center justify-center min-h-[400px] animate-fade-in">
      <Alert variant="destructive" className="glass-card border-red-500/30 max-w-2xl">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-red-500/10 rounded-full">
            <AlertCircle className="h-6 w-6 text-red-500" />
          </div>
          <div className="flex-1 space-y-3">
            <AlertTitle className="text-lg font-display font-semibold">
              Something went wrong
            </AlertTitle>
            <AlertDescription className="font-body text-base">
              {error}. Check your connection, then tap Try Again.
            </AlertDescription>
            <div className="mt-4 flex flex-wrap gap-3">
              {onRetry && (
                <Button onClick={onRetry} disabled={retrying} variant="outline" className="gap-2 min-h-11">
                  <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} />
                  {retrying ? "Trying…" : "Try Again"}
                </Button>
              )}
              <Button asChild variant="ghost" className="gap-2 min-h-11">
                <Link to="/"><Home className="h-4 w-4" />Go Home</Link>
              </Button>
            </div>
          </div>
        </div>
      </Alert>
    </div>
  );
};

export default DirectoryErrorState;
