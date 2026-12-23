import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle, Home } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";

// Hosting answers this path with HTTP 404 while still serving the app.
const NOT_FOUND_PATH = "/404";

// Render for unknown routes and for items the server confirmed missing (e.g. `/page/:id`).
// The redirect is irreversible: never render while loading, on other errors, or before auth resolves.
export default function NotFound() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);

    // Full-page navigation: a client-side route change sends no request, so no 404 status.
    if (window.location.pathname.replace(/\/$/, "") !== NOT_FOUND_PATH) {
      window.location.replace(NOT_FOUND_PATH);
    }

    return () => robots.remove();
  }, []);

  const handleGoHome = () => {
    setLocation("/");
  };

  return (
    <div className="not-found-shell">
      <Card className="not-found-card">
        <CardContent>
          <div className="not-found-icon">
            <AlertCircle size={30} strokeWidth={1.7} />
          </div>

          <p className="not-found-code">ERRO 404</p>

          <h1 className="not-found-title">Página não encontrada</h1>

          <p className="not-found-copy">
            O endereço informado não existe ou não está mais disponível.
            Retorne à área de cálculo para continuar.
          </p>

          <div
            id="not-found-button-group"
          >
            <Button
              onClick={handleGoHome}
              className="not-found-action"
            >
              <Home size={16} />
              Voltar ao início
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
