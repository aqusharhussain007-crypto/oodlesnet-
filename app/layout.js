import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import DrawerProvider from "@/components/DrawerProvider";

export const metadata = {
  metadataBase: new URL("https://storechowk.com"),
  alternates: {
    canonical: "/",
  },
  title: {
    default: "Store Chowk – Compare Prices & Buy Smarter",
    template: "%s | Store Chowk",
  },
  description:
    "Compare product prices across Amazon, Flipkart, Meesho, Ajio and other Indian stores. Discover deals and find the right price on Store Chowk.",
  keywords: [
    "price comparison india",
    "compare prices online",
    "best deals india",
    "cheap products online",
    "storechowk",
  ],

  verification: {
    google: [
      "rSQNNpBiW-oZrVrExVKSDt9QIQslHEufnnppAMTHAeI",
      "wpEDPk0zYhmRjCy9cQlrxqj89ChuS9NNO9qIF2ixd0Q",
    ],
  },

  openGraph: {
    type: "website",
    siteName: "Store Chowk",
    url: "https://storechowk.com/",
    title: "Store Chowk – Compare Prices & Find Best Deals in India",
    description:
      "Compare prices across Amazon, Flipkart, Meesho, Ajio and more. Find competitive prices and trending deals on Store Chowk.",
    images: [
      {
        url: "/storechowk-logo.svg",
        width: 512,
        height: 512,
        alt: "Store Chowk Logo",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Store Chowk – Compare Prices & Find Best Deals in India",
    description:
      "Compare prices across top Indian stores and find competitive deals.",
    images: ["/storechowk-logo.svg"],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          background: "#e4e9f1",
        }}
      >
        {/* ✅ Global UI State */}
        <DrawerProvider>
          <Navbar />
          <main style={{ flex: 1 }}>{children}</main>
          <Footer />
        </DrawerProvider>
      </body>
    </html>
  );
}
