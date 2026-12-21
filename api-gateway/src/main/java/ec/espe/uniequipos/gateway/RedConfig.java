package ec.espe.uniequipos.gateway;

import java.security.Security;

import org.springframework.cloud.gateway.config.HttpClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;

import io.netty.resolver.DefaultAddressResolverGroup;
import reactor.netty.http.client.HttpClient;

/**
 * Resolución de nombres de los microservicios.
 *
 * Por defecto Reactor Netty guarda en caché la IP de cada servicio durante el TTL
 * que entrega el DNS de Docker (10 minutos). Si un contenedor se reinicia con otra IP,
 * el gateway seguía llamando a la IP vieja y el servicio aparecía caído hasta reiniciar
 * el gateway. Aquí se usa el resolvedor de la JVM con una caché de 5 segundos.
 */
@Configuration
public class RedConfig {

	/** Debe llamarse antes de cualquier resolución de nombres: la JVM lee estos valores una sola vez. */
	static void cacheCorta() {
		Security.setProperty("networkaddress.cache.ttl", "5");
		Security.setProperty("networkaddress.cache.negative.ttl", "0");
	}

	static HttpClient conResolucionActual(HttpClient cliente) {
		return cliente.resolver(DefaultAddressResolverGroup.INSTANCE);
	}

	/** Para las rutas del gateway hacia los microservicios. */
	@Bean
	public HttpClientCustomizer resolucionActual() {
		return RedConfig::conResolucionActual;
	}

	/** Para las llamadas propias del gateway: validar sesión y revisar /health. */
	@Bean
	public WebClient webClientInterno() {
		return WebClient.builder()
				.clientConnector(new ReactorClientHttpConnector(conResolucionActual(HttpClient.create())))
				.build();
	}

}
