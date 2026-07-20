# StickyTodo sync API — multi-stage image for Jenkins → Harbor
# Build context: server/ (directory that contains StickyTodo.sln)

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY StickyTodo.sln ./
COPY src/StickyTodo.Domain/StickyTodo.Domain.csproj src/StickyTodo.Domain/
COPY src/StickyTodo.Application/StickyTodo.Application.csproj src/StickyTodo.Application/
COPY src/StickyTodo.Infrastructure/StickyTodo.Infrastructure.csproj src/StickyTodo.Infrastructure/
COPY src/StickyTodo.Api/StickyTodo.Api.csproj src/StickyTodo.Api/

RUN dotnet restore StickyTodo.sln

COPY src/ src/
RUN dotnet publish src/StickyTodo.Api/StickyTodo.Api.csproj \
    -c Release \
    -o /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_EnableDiagnostics=0

COPY --from=build /app/publish .

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["dotnet", "StickyTodo.Api.dll"]
