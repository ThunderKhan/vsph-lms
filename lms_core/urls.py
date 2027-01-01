# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""
URL configuration for lms_core project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.http import HttpResponse
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.views.static import serve
from rest_framework_simplejwt.tokens import AccessToken
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
    SpectacularRedocView,
)

API_ORG_PREFIX = "lms/api/organizations/"


def media_serve(request, path, document_root=None, show_indexes=False):
    """
    Serve media files, authenticating via session or ?access_token= query param.

    The browser's <video> tag cannot send a Bearer Authorization header, so
    course video URLs carry the JWT as a query parameter.  Session auth still
    works for normal browser navigation.
    """
    User = get_user_model()

    # Session auth (normal browser navigation).
    if request.user.is_authenticated:
        return serve(request, path, document_root=document_root, show_indexes=show_indexes)

    # Token from query parameter (e.g. <video src="?access_token=...">).
    token = request.GET.get("access_token")
    if token:
        try:
            access = AccessToken(token)
            user = User.objects.get(id=access["user_id"])
            if user.is_active:
                request.user = user
                return serve(request, path, document_root=document_root, show_indexes=show_indexes)
        except Exception:
            pass

    return HttpResponse("Unauthorized", status=401)


urlpatterns = [
    path("admin/", admin.site.urls),
    # ── API ───────────────────────────────────────────────────────────────────
    # All LMS API endpoints are namespaced under /lms/api/ so they can be
    # reverse-proxied alongside CRM (/crm/api/) and the portal (/).
    path("lms/api/", include([
        path("", include("accounts.urls")),
        path("", include("rbac.urls")),
        path("organizations/", include("organizations.urls")),
        path("admin/", include("organizations.platform_urls")),
        path("organizations/", include("analytics.urls")),
        path("", include("curriculum.urls")),
        path("", include("gamification.urls")),
        path("schema/", SpectacularAPIView.as_view(), name="schema"),
        path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
        path("redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    ])),
]
# Media files served under /lms/media/ with authentication required.
# In production (ticket 005), nginx handles this with appropriate caching/auth.
# Here, Django serves media only to authenticated users.
if not settings.USE_S3:
    urlpatterns += [
        path(
            f"{settings.MEDIA_URL.lstrip('/')}<path:path>",
            media_serve,
            {"document_root": settings.MEDIA_ROOT},
        ),
    ]