# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from django.urls import path

from .views import PlatformAuditLogListAPIView, PlatformDashboardAPIView

urlpatterns = [
    path("dashboard/", PlatformDashboardAPIView.as_view(), name="platform-dashboard"),
    path("audit-logs/", PlatformAuditLogListAPIView.as_view(), name="platform-audit-logs"),
]
