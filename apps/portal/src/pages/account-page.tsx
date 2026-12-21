import { PageSkeleton } from '../components/loading';
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  BookUser,
  CheckCircle2,
  ChevronRight,
  Clock,
  Landmark,
  UserCog,
} from "lucide-react";
import { citizenReady, formatMobile, serviceLabels } from "@arkiva/shared";
import { Alert, Button } from "../components/form";
import { ApiError, api, queryClient, useMe } from "../lib/api";
import { StatusBadge, formatDate } from "./request/request-page";

/** Faqja e llogarisë: kërkesa e re dhe kërkesat e mia */
export function AccountPage() {
  const { data: me, isLoading } = useMe();
  const navigate = useNavigate();
  const [starting, setStarting] = useState<"BIOGRAFIKE" | "PRONESORE" | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const requests = useQuery({
    queryKey: ["requests"],
    queryFn: api.requests,
    enabled: !!me,
    staleTime: 0,
  });
  if (isLoading) return <PageSkeleton kind="account" />;
  if (!me) return <Navigate to="/hyrje" replace />;
  if (!citizenReady(me)) {
    return <Navigate to="/regjistrim" replace />;
  }

  const verified = me.idStatus === "E_VERIFIKUAR";
  // Kërkesat bëhen vetëm pasi Informacioni të verifikojë profilin
  const locked = me.idCheckRequired && !verified;

  const start = async (service: "BIOGRAFIKE" | "PRONESORE") => {
    setStartError(null);
    setStarting(service);
    try {
      const created = await api.createRequest(service);
      queryClient.setQueryData(["request", created.id], created);
      queryClient.invalidateQueries({ queryKey: ["requests"] });
      navigate(`/kerkesa/${created.id}`);
    } catch (e) {
      setStartError(
        e instanceof ApiError
          ? e.message
          : "Ndodhi një gabim. Provoni përsëri.",
      );
      setStarting(null);
    }
  };

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Mirë se vini, {me.firstName}</h1>
      </div>

      <div className="account">
        <div className="account__main">
          {!!requests.data?.length && (
            <section className="panel">
              <div className="panel__body panel__body--list">
                <h2 className="panel__title">Kërkesat e mia</h2>
              </div>
              <ul className="req-list">
                {requests.data.map((r) => (
                  <li key={r.id}>
                    <Link to={`/kerkesa/${r.id}`} className="req">
                      <span className="req__main">
                        <span className="req__code">{r.code ?? "Pa numër"}</span>
                        <span className="req__title">
                          {serviceLabels[r.serviceType]}
                          {r.subjectName && ` · ${r.subjectName}`}
                        </span>
                      </span>
                      <span className="req__side">
                        <StatusBadge status={r.status} review={r.pagesSlipInReview} />
                        <span className="req__date">
                          {r.status === "DRAFT"
                            ? `Ndryshuar ${formatDate(r.updatedAt)}`
                            : `Dërguar ${formatDate(r.submittedAt ?? r.createdAt)}`}
                        </span>
                      </span>
                      <ChevronRight
                        size={18}
                        aria-hidden
                        className="req__chev"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel">
            <div className="panel__body">
              <h2 className="panel__title">Kërkesë e re</h2>
              <p className="panel__desc">
                Zgjidhni llojin e të dhënave që kërkoni.
              </p>
              {locked && (
                <div style={{ marginTop: 16 }}>
                  <Alert
                    tone="info"
                    icon={<Clock size={18} />}
                    title="Profili juaj po verifikohet"
                  >
                    Kërkesat mund të bëhen pasi punonjësi i Informacionit të
                    verifikojë profilin tuaj. Do t'ju njoftojmë me email.
                  </Alert>
                </div>
              )}
              {startError && (
                <div style={{ marginTop: 16 }}>
                  <Alert
                    tone="error"
                    icon={<AlertCircle size={18} />}
                    title={startError}
                  />
                </div>
              )}
              <div className="services">
                <article className="service">
                  <BookUser size={22} className="service__icon" aria-hidden />
                  <h3 className="service__title">Të dhëna biografike</h3>
                  <p className="service__desc">
                    Dokumente personale, shkollore, vite pune, të përndjekur
                    politikë, veteranë.
                  </p>
                  <p className="service__fee">
                    500 lekë · normal <span>15 ditë pune</span>
                    <br />
                    4.000 lekë · i përshpejtuar <span>deri në 3 ditë pune</span>
                  </p>
                  <Button
                    size="sm"
                    onClick={() => start("BIOGRAFIKE")}
                    loading={starting === "BIOGRAFIKE"}
                    disabled={!!starting || locked}
                  >
                    Fillo kërkesën
                  </Button>
                </article>
                <article className="service">
                  <Landmark size={22} className="service__icon" aria-hidden />
                  <h3 className="service__title">Të dhëna pronësore</h3>
                  <p className="service__desc">
                    Origjina e pronës, leje ndërtimi, akte noteriale,
                    shpronësime, privatizime.
                  </p>
                  <p className="service__fee">
                    1.500 lekë · normal <span>23 ditë pune</span>
                    <br />
                    10.000 lekë · i përshpejtuar{" "}
                    <span>deri në 5 ditë pune</span>
                  </p>
                  <Button
                    size="sm"
                    onClick={() => start("PRONESORE")}
                    loading={starting === "PRONESORE"}
                    disabled={!!starting || locked}
                  >
                    Fillo kërkesën
                  </Button>
                </article>
              </div>
            </div>
          </section>
        </div>

        <aside className="panel">
          <div className="panel__body">
            <h2 className="panel__title" style={{ fontSize: 16 }}>
              Të dhënat e llogarisë
            </h2>
            <dl className="facts">
              <dt>Emri</dt>
              <dd>
                {me.firstName} {me.lastName}
              </dd>
              <dt>Atësia</dt>
              <dd>{me.fatherName}</dd>
              <dt>Email</dt>
              <dd style={{ wordBreak: "break-all" }}>{me.email}</dd>
              <dt>Celulari</dt>
              <dd>{formatMobile(me.phone)}</dd>
            </dl>
            <ul className="status-list">
              <li data-ok>
                <CheckCircle2 size={16} aria-hidden /> Email-i i konfirmuar
              </li>
              {!me.idCheckRequired ? null : verified ? (
                <li data-ok>
                  <CheckCircle2 size={16} aria-hidden /> Profili i verifikuar
                </li>
              ) : me.idStatus === "PER_KONTROLL_MANUAL" ||
                me.idStatus === "NE_PERPUNIM" ? (
                <li>
                  <Clock size={16} aria-hidden /> Profili në verifikim nga Informacioni
                </li>
              ) : (
                <li>
                  <Clock size={16} aria-hidden />{" "}
                  <Link to="/regjistrim">Ngarkoni foton e kartës</Link>
                </li>
              )}
            </ul>
            <Link to="/profili" className="btn btn--secondary btn--sm btn--block" style={{ marginTop: 18 }}>
              <UserCog size={15} aria-hidden /> Menaxho profilin
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
